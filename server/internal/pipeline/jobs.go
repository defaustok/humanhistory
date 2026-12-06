package pipeline

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/riverqueue/river/rivertype"

	"github.com/defaustok/humanhistory/server/internal/day"
)

// ---------- job args ----------

// LiveDayArgs runs a day end-to-end synchronously and publishes it.
type LiveDayArgs struct {
	Day string `json:"day"`
}

func (LiveDayArgs) Kind() string { return "live_day" }

func (LiveDayArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: "live", MaxAttempts: 5, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

// CollectDayArgs collects one backfill day.
type CollectDayArgs struct {
	Day string `json:"day"`
}

func (CollectDayArgs) Kind() string { return "collect_day" }

func (CollectDayArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: "collect", MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

// TickArgs is the periodic scheduler heartbeat.
type TickArgs struct{}

func (TickArgs) Kind() string { return "tick" }

func (TickArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 1, UniqueOpts: river.UniqueOpts{ByPeriod: 4 * time.Minute}}
}

// ---------- workers ----------

type liveDayWorker struct {
	river.WorkerDefaults[LiveDayArgs]
	p *Processor
}

func (w *liveDayWorker) Timeout(*river.Job[LiveDayArgs]) time.Duration { return time.Hour }

func (w *liveDayWorker) Work(ctx context.Context, job *river.Job[LiveDayArgs]) error {
	d, err := day.Parse(job.Args.Day)
	if err != nil {
		return river.JobCancel(err)
	}
	err = w.p.RunSync(ctx, d, "live", "published")
	if err != nil && job.Attempt >= job.MaxAttempts {
		_ = w.p.Store.SetStatus(ctx, d, "failed", err.Error())
		w.p.Notify.Send(ctx, fmt.Sprintf("live day %s FAILED after %d attempts: %v", job.Args.Day, job.Attempt, err))
	}
	if err == nil {
		row, _ := w.p.Store.GetDay(ctx, d)
		w.p.Log.Info("live day published", "day", job.Args.Day, "title", row.Title, "cost_usd", row.CostUSD)
	}
	return err
}

type collectDayWorker struct {
	river.WorkerDefaults[CollectDayArgs]
	p *Processor
}

func (w *collectDayWorker) Timeout(*river.Job[CollectDayArgs]) time.Duration { return 45 * time.Minute }

func (w *collectDayWorker) Work(ctx context.Context, job *river.Job[CollectDayArgs]) error {
	d, err := day.Parse(job.Args.Day)
	if err != nil {
		return river.JobCancel(err)
	}
	if err := w.p.Collect(ctx, d); err != nil {
		status := "collecting"
		if job.Attempt >= job.MaxAttempts {
			status = "failed"
		}
		_ = w.p.Store.SetStatus(ctx, d, status, "collect: "+err.Error())
		return err
	}
	return nil
}

type tickWorker struct {
	river.WorkerDefaults[TickArgs]
	p      *Processor
	client func() *river.Client[pgx.Tx]
}

func (w *tickWorker) Timeout(*river.Job[TickArgs]) time.Duration { return 30 * time.Minute }

// Work runs every 5 minutes: live watchdog, batch polling, backfill scheduling, budget alerts.
func (w *tickWorker) Work(ctx context.Context, _ *river.Job[TickArgs]) error {
	p := w.p
	now := time.Now().UTC()

	// Live watchdog: once past the run hour, make sure yesterday is (being) published.
	if now.Hour() >= p.Cfg.LiveRunHourUTC {
		y := day.Yesterday(now)
		row, err := p.Store.GetDay(ctx, y)
		if err != nil || (row.Status != "published" && row.Status != "failed") {
			if _, err := w.client().Insert(ctx, LiveDayArgs{Day: day.Format(y)}, nil); err != nil {
				p.Log.Error("enqueue live day", "err", err)
			}
		}
	}

	if p.LLM != nil {
		if err := p.PollBatches(ctx); err != nil {
			p.Log.Error("poll batches", "err", err)
		}
		p.BudgetAlerts(ctx, now)
	}

	if !p.BackfillEnabled(ctx) {
		return nil
	}
	last := day.Yesterday(now).AddDate(0, 0, -1)
	if _, err := p.Store.EnsureDays(ctx, p.Cfg.BackfillStart, last, "backfill"); err != nil {
		return err
	}
	// Collection: keep up to N days in flight, newest first.
	inflight, err := p.Store.DaysWithStatus(ctx, "backfill", 100, "collecting")
	if err != nil {
		return err
	}
	if free := p.Cfg.BackfillMaxInFlightCollect*2 - len(inflight); free > 0 {
		days, err := p.Store.ClaimDays(ctx, "pending", "collecting", "backfill", free)
		if err != nil {
			return err
		}
		for _, d := range days {
			if _, err := w.client().Insert(ctx, CollectDayArgs{Day: day.Format(d)}, nil); err != nil {
				p.Log.Error("enqueue collect", "err", err)
			}
		}
	}
	if p.LLM == nil {
		return nil
	}
	if _, err := p.SubmitBriefBatch(ctx, 150); err != nil {
		p.Log.Error("brief batch", "err", err)
	}
	if _, err := p.SubmitWriterBatch(ctx, now, 60); err != nil {
		p.Log.Error("writer batch", "err", err)
	}
	return nil
}

// ---------- client ----------

// NewRiver builds the River client with workers and the periodic tick.
func NewRiver(p *Processor) (*river.Client[pgx.Tx], error) {
	workers := river.NewWorkers()
	var client *river.Client[pgx.Tx]
	river.AddWorker(workers, &liveDayWorker{p: p})
	river.AddWorker(workers, &collectDayWorker{p: p})
	river.AddWorker(workers, &tickWorker{p: p, client: func() *river.Client[pgx.Tx] { return client }})
	var err error
	client, err = river.NewClient(riverpgxv5.New(p.Store.Pool), &river.Config{
		Logger: p.Log,
		Queues: map[string]river.QueueConfig{
			river.QueueDefault: {MaxWorkers: 1},
			"live":             {MaxWorkers: 1},
			"collect":          {MaxWorkers: max(1, p.Cfg.BackfillMaxInFlightCollect)},
		},
		Workers: workers,
		PeriodicJobs: []*river.PeriodicJob{
			river.NewPeriodicJob(river.PeriodicInterval(5*time.Minute),
				func() (river.JobArgs, *river.InsertOpts) { return TickArgs{}, nil },
				&river.PeriodicJobOpts{RunOnStart: true}),
		},
		RescueStuckJobsAfter: 90 * time.Minute,
	})
	return client, err
}

var _ rivertype.JobRow
