package jobs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"

	"github.com/defaustok/humanhistory/server/internal/analyze"
	"github.com/defaustok/humanhistory/server/internal/briefing"
	"github.com/defaustok/humanhistory/server/internal/explain"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/ingest"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/localize"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// Scheduling constants.
const (
	// ActiveWindow is how recently a user must have used the app to get background refreshes.
	ActiveWindow = 3 * 24 * time.Hour
	// PeriodicRefresh is the background refresh interval for active users.
	PeriodicRefresh = 2 * time.Hour
	// analyzeRounds bounds how many analyze batches one job runs back to back.
	analyzeRounds = 3
)

// Deps are the components the workers run.
type Deps struct {
	Store     *store.Store
	Log       *slog.Logger
	Notify    *notify.Notifier
	Gov       *llm.Governor
	Profiles  *profile.Repo
	Budget    *feed.Budget
	Ingester  *ingest.Ingester
	Analyzer  *analyze.Analyzer
	Curator   *feed.Curator
	Distiller *feed.Distiller
	Resolver  *feed.Resolver
	Explainer *explain.Writer
	Briefer   *briefing.Writer
	Localizer *localize.Localizer

	// IngestActive registers the Event Registry schedules (ingest_tick, ingest_targeted, er_usage).
	IngestActive     bool
	IngestInterval   time.Duration
	TargetedInterval time.Duration
}

// queue returns a Queue that enqueues through the River client running the current job.
func (d *Deps) queue(ctx context.Context) *Queue {
	return &Queue{Client: river.ClientFromContext[pgx.Tx](ctx), Pool: d.Store.Pool, Profiles: d.Profiles, Budget: d.Budget}
}

// NewWorkerClient builds the River client with every worker and the periodic schedules.
func NewWorkerClient(d *Deps) (*river.Client[pgx.Tx], error) {
	workers := river.NewWorkers()
	river.AddWorker(workers, &ingestTickWorker{d: d})
	river.AddWorker(workers, &ingestTargetedWorker{d: d})
	river.AddWorker(workers, &usageWorker{d: d})
	river.AddWorker(workers, &pruneWorker{d: d})
	river.AddWorker(workers, &analyzeWorker{d: d})
	river.AddWorker(workers, &curateUserWorker{d: d})
	river.AddWorker(workers, &curateActiveWorker{d: d})
	river.AddWorker(workers, &distillWorker{d: d})
	river.AddWorker(workers, &memoDailyWorker{d: d})
	river.AddWorker(workers, &resolveWorker{d: d})
	river.AddWorker(workers, &budgetWorker{d: d})
	river.AddWorker(workers, &explainWorker{d: d})
	river.AddWorker(workers, &localizeWorker{d: d})
	river.AddWorker(workers, &briefWorker{d: d})
	river.AddWorker(workers, &briefingsActiveWorker{d: d})

	return river.NewClient(riverpgxv5.New(d.Store.Pool), &river.Config{
		Logger: d.Log,
		Queues: map[string]river.QueueConfig{
			river.QueueDefault: {MaxWorkers: 4},
			QueueIngest:        {MaxWorkers: 1},
			QueueAnalyze:       {MaxWorkers: 1},
			QueueExplain:       {MaxWorkers: 2},
		},
		Workers:              workers,
		PeriodicJobs:         Schedules(d.IngestActive, d.IngestInterval, d.TargetedInterval),
		RescueStuckJobsAfter: 30 * time.Minute,
	})
}

// Schedules returns the periodic jobs. Each is unique within its interval, so the RunOnStart insert
// after a deploy doesn't repeat a run that already happened in the current bucket.
func Schedules(ingestActive bool, ingestEvery, targetedEvery time.Duration) []*river.PeriodicJob {
	every := func(d time.Duration, args river.JobArgs) *river.PeriodicJob {
		return river.NewPeriodicJob(river.PeriodicInterval(d),
			func() (river.JobArgs, *river.InsertOpts) { return args, &river.InsertOpts{UniqueOpts: oncePer(d)} },
			&river.PeriodicJobOpts{ID: args.Kind(), RunOnStart: true})
	}
	jobs := []*river.PeriodicJob{
		every(PeriodicRefresh, CurateActiveArgs{}),
		every(24*time.Hour, MemoDailyArgs{}),
		every(24*time.Hour, PruneArgs{}),
		every(time.Hour, BudgetCheckArgs{}),
		every(time.Hour, BriefingsActiveArgs{}),
	}
	if ingestActive {
		jobs = append(jobs,
			every(time.Hour, UsageArgs{}),
			every(ingestEvery, IngestTickArgs{}),
			every(targetedEvery, IngestTargetedArgs{}),
		)
	}
	return jobs
}

// ---------- ingestion ----------

type ingestTickWorker struct {
	river.WorkerDefaults[IngestTickArgs]
	d *Deps
}

func (w *ingestTickWorker) Timeout(*river.Job[IngestTickArgs]) time.Duration { return 5 * time.Minute }

func (w *ingestTickWorker) Work(ctx context.Context, _ *river.Job[IngestTickArgs]) error {
	res, err := w.d.Ingester.Tick(ctx)
	if err != nil {
		return err
	}
	return enqueueAnalyze(ctx, res.NeedAnalysis)
}

type ingestTargetedWorker struct {
	river.WorkerDefaults[IngestTargetedArgs]
	d *Deps
}

func (w *ingestTargetedWorker) Timeout(*river.Job[IngestTargetedArgs]) time.Duration {
	return 10 * time.Minute
}

func (w *ingestTargetedWorker) Work(ctx context.Context, _ *river.Job[IngestTargetedArgs]) error {
	res, err := w.d.Ingester.Targeted(ctx)
	if qerr := enqueueAnalyze(ctx, res.NeedAnalysis); qerr != nil {
		return errors.Join(err, qerr)
	}
	return err
}

func enqueueAnalyze(ctx context.Context, need int) error {
	if need == 0 {
		return nil
	}
	if _, err := river.ClientFromContext[pgx.Tx](ctx).Insert(ctx, AnalyzeArgs{}, nil); err != nil {
		return fmt.Errorf("enqueue analyze: %w", err)
	}
	return nil
}

type usageWorker struct {
	river.WorkerDefaults[UsageArgs]
	d *Deps
}

func (w *usageWorker) Work(ctx context.Context, _ *river.Job[UsageArgs]) error {
	_, err := w.d.Ingester.CheckUsage(ctx, nil)
	return err
}

type pruneWorker struct {
	river.WorkerDefaults[PruneArgs]
	d *Deps
}

func (w *pruneWorker) Work(ctx context.Context, _ *river.Job[PruneArgs]) error {
	res, err := w.d.Ingester.Prune(ctx)
	if err != nil {
		return err
	}
	briefings, err := briefing.Prune(ctx, w.d.Store.Pool)
	if err != nil {
		return err
	}
	w.d.Log.Info("pruned", "bodies", res.BodiesCleared, "stories", res.StoriesDeleted, "articles", res.ArticlesDeleted,
		"briefings", briefings)
	return nil
}

// ---------- analysis ----------

type analyzeWorker struct {
	river.WorkerDefaults[AnalyzeArgs]
	d *Deps
}

func (w *analyzeWorker) Timeout(*river.Job[AnalyzeArgs]) time.Duration { return 20 * time.Minute }

func (w *analyzeWorker) Work(ctx context.Context, _ *river.Job[AnalyzeArgs]) error {
	for range analyzeRounds {
		res, err := w.d.Analyzer.Run(ctx)
		if err != nil {
			return err
		}
		if err := w.d.reexplain(ctx, res.Reanalyzed); err != nil {
			// Only an update card waits; retrying would repeat the analysis.
			w.d.Log.Warn("re-explain", "stories", res.Reanalyzed, "err", err)
		}
		if res.Pending < analyze.BatchLimit || res.Analyzed+res.Skipped == 0 {
			return nil
		}
	}
	return nil
}

// reexplain asks for a new explainer of the grown stories whose explainer is out of date.
func (d *Deps) reexplain(ctx context.Context, grown []int64) error {
	due, err := explain.DueForReexplain(ctx, d.Store.Pool, grown, time.Now())
	if err != nil {
		return err
	}
	q := d.queue(ctx)
	for _, id := range due {
		if err := q.Explain(ctx, id, PriorityNormal); err != nil {
			return err
		}
	}
	return nil
}

// ---------- personal layer ----------

type curateUserWorker struct {
	river.WorkerDefaults[CurateUserArgs]
	d *Deps
}

func (w *curateUserWorker) Timeout(*river.Job[CurateUserArgs]) time.Duration { return 4 * time.Minute }

func (w *curateUserWorker) Work(ctx context.Context, job *river.Job[CurateUserArgs]) error {
	res, err := w.d.Curator.Curate(ctx, job.Args.UserID)
	if err != nil {
		return cancelPermanent(err)
	}
	q := w.d.queue(ctx)
	for _, r := range res.Explain {
		prio := PriorityNormal
		if r.Top {
			prio = PriorityTop
		}
		if err := q.Explain(ctx, r.StoryID, prio); err != nil {
			// The cards are written; the explainer is asked for again when a reader opens it.
			w.d.Log.Warn("explain after curate", "story", r.StoryID, "err", err)
		}
	}
	return nil
}

// cancelPermanent stops retries for errors a retry can't fix.
func cancelPermanent(err error) error {
	if errors.Is(err, feed.ErrBudget) || errors.Is(err, feed.ErrNotOnboarded) || errors.Is(err, store.ErrNotFound) ||
		errors.Is(err, llm.ErrRefused) {
		return river.JobCancel(err)
	}
	return err
}

type curateActiveWorker struct {
	river.WorkerDefaults[CurateActiveArgs]
	d *Deps
}

func (w *curateActiveWorker) Work(ctx context.Context, _ *river.Job[CurateActiveArgs]) error {
	users, err := w.d.Profiles.ActiveUsers(ctx, time.Now().Add(-ActiveWindow))
	if err != nil {
		return fmt.Errorf("active users: %w", err)
	}
	q := w.d.queue(ctx)
	queued := 0
	for _, u := range users {
		// A refresh within the last hour (the user opened the feed) is recent enough.
		status, err := q.Refresh(ctx, u, PeriodicRefresh/2, "periodic")
		if err != nil {
			w.d.Log.Warn("periodic refresh", "user", u, "err", err)
			continue
		}
		if status == StatusQueued {
			queued++
		}
	}
	w.d.Log.Info("periodic refresh", "active_users", len(users), "queued", queued)
	return nil
}

type distillWorker struct {
	river.WorkerDefaults[DistillMemoArgs]
	d *Deps
}

func (w *distillWorker) Timeout(*river.Job[DistillMemoArgs]) time.Duration { return 2 * time.Minute }

func (w *distillWorker) Work(ctx context.Context, job *river.Job[DistillMemoArgs]) error {
	_, err := w.d.Distiller.Distill(ctx, job.Args.UserID)
	return cancelPermanent(err)
}

type memoDailyWorker struct {
	river.WorkerDefaults[MemoDailyArgs]
	d *Deps
}

func (w *memoDailyWorker) Work(ctx context.Context, _ *river.Job[MemoDailyArgs]) error {
	users, err := w.d.Profiles.ActiveUsers(ctx, time.Now().Add(-ActiveWindow))
	if err != nil {
		return fmt.Errorf("active users: %w", err)
	}
	q := w.d.queue(ctx)
	for _, u := range users {
		p, err := w.d.Profiles.Get(ctx, u)
		if err != nil || p == nil {
			continue
		}
		n, err := feed.ExplicitEventsSince(ctx, w.d.Store.Pool, u, p.MemoUpdatedAt)
		if err != nil || n == 0 {
			continue
		}
		if err := q.DistillMemo(ctx, u); err != nil {
			w.d.Log.Warn("daily memo", "user", u, "err", err)
		}
	}
	return nil
}

type resolveWorker struct {
	river.WorkerDefaults[ResolveInterestArgs]
	d *Deps
}

func (w *resolveWorker) Timeout(*river.Job[ResolveInterestArgs]) time.Duration { return time.Minute }

func (w *resolveWorker) Work(ctx context.Context, job *river.Job[ResolveInterestArgs]) error {
	return cancelPermanent(w.d.Resolver.Resolve(ctx, job.Args.InterestID))
}

// ---------- understanding ----------

// deepTimeout bounds one explain or brief job: the Opus call may take up to 5 minutes.
const deepTimeout = 6 * time.Minute

// deepFailure turns an explain, brief or localize error into the job outcome: work the budget deferred waits for
// the next UTC day (a snooze doesn't use an attempt), and failures a retry can't fix stop. A failed run leaves its
// request open, so readers stop asking until feed.ExplainRequestTTL has passed.
func deepFailure(err error) error {
	switch {
	case errors.Is(err, llm.ErrDeferred):
		return river.JobSnooze(llm.UntilTomorrow(time.Now()))
	case errors.Is(err, explain.ErrNoMaterial), errors.Is(err, explain.ErrUnusable),
		errors.Is(err, briefing.ErrTooFew), errors.Is(err, briefing.ErrUnusable):
		return river.JobCancel(err)
	}
	return cancelPermanent(err)
}

type explainWorker struct {
	river.WorkerDefaults[ExplainStoryArgs]
	d *Deps
}

func (w *explainWorker) Timeout(*river.Job[ExplainStoryArgs]) time.Duration { return deepTimeout }

func (w *explainWorker) Work(ctx context.Context, job *river.Job[ExplainStoryArgs]) error {
	s, err := w.d.Explainer.Explain(ctx, job.Args.StoryID)
	if err != nil {
		return deepFailure(err)
	}
	targets, err := localize.StoryTargets(ctx, w.d.Store.Pool, s.StoryID)
	w.d.localizeAhead(ctx, localize.Key{Kind: localize.KindExplainer, ID: s.StoryID, Version: s.Version}, targets, err)
	return nil
}

type briefWorker struct {
	river.WorkerDefaults[BriefScopeArgs]
	d *Deps
}

func (w *briefWorker) Timeout(*river.Job[BriefScopeArgs]) time.Duration { return deepTimeout }

func (w *briefWorker) Work(ctx context.Context, job *river.Job[BriefScopeArgs]) error {
	b, err := w.d.Briefer.Brief(ctx, job.Args.Scope)
	if err != nil {
		return deepFailure(err)
	}
	targets, err := briefing.Targets(ctx, w.d.Store.Pool, b.Scope)
	w.d.localizeAhead(ctx, localize.Key{Kind: localize.KindBriefing, ID: b.ID}, targets, err)
	return nil
}

// localizeAhead enqueues the views of new content for its readers' languages, so it is ready when they open it.
// A failure (including finding the targets) is only logged: the content is saved, and a reader who opens it
// asks for their view then.
func (d *Deps) localizeAhead(ctx context.Context, k localize.Key, targets []localize.Target, err error) {
	if err == nil {
		err = d.queue(ctx).Localize(ctx, k, targets, PriorityTop)
	}
	if err != nil {
		d.Log.Warn("localize ahead", "kind", k.Kind, "id", k.ID, "err", err)
	}
}

type localizeWorker struct {
	river.WorkerDefaults[LocalizeViewArgs]
	d *Deps
}

func (w *localizeWorker) Timeout(*river.Job[LocalizeViewArgs]) time.Duration { return 3 * time.Minute }

func (w *localizeWorker) Work(ctx context.Context, job *river.Job[LocalizeViewArgs]) error {
	a := job.Args
	k := localize.Key{Kind: a.View, ID: a.ID, Version: a.Version, Target: localize.Target{Lang: a.Lang, Style: a.Style}}
	return deepFailure(w.d.Localizer.Run(ctx, k, job.Attempt >= job.MaxAttempts))
}

type briefingsActiveWorker struct {
	river.WorkerDefaults[BriefingsActiveArgs]
	d *Deps
}

func (w *briefingsActiveWorker) Work(ctx context.Context, _ *river.Job[BriefingsActiveArgs]) error {
	scopes, err := briefing.DueScopes(ctx, w.d.Store.Pool, time.Now())
	if err != nil {
		return err
	}
	q := w.d.queue(ctx)
	for _, s := range scopes {
		if err := q.Brief(ctx, s, PriorityNormal); err != nil {
			return err
		}
	}
	w.d.Log.Info("briefings refresh", "due", len(scopes))
	return nil
}

// ---------- budget ----------

type budgetWorker struct {
	river.WorkerDefaults[BudgetCheckArgs]
	d *Deps
}

func (w *budgetWorker) Work(ctx context.Context, _ *river.Job[BudgetCheckArgs]) error {
	return BudgetAlert(ctx, w.d.Store, w.d.Gov, w.d.Notify, time.Now())
}

// AlertLevel returns the highest alert threshold (50, 80 or 95 percent) the spend has crossed, or 0.
func AlertLevel(spent, budget float64) int {
	if budget <= 0 {
		return 0
	}
	pct := spent / budget * 100
	level := 0
	for _, l := range []int{50, 80, 95} {
		if pct >= float64(l) {
			level = l
		}
	}
	return level
}

// BudgetAlert sends a Telegram alert the first time each threshold is crossed in a month.
func BudgetAlert(ctx context.Context, st *store.Store, gov *llm.Governor, n *notify.Notifier, now time.Time) error {
	s, err := gov.Status(ctx, now)
	if err != nil {
		return fmt.Errorf("budget status: %w", err)
	}
	level := AlertLevel(s.Spent, s.Cap)
	key := "budget_alert_" + now.UTC().Format("2006-01")
	prev, _ := strconv.Atoi(st.GetSetting(ctx, key, "0"))
	if level <= prev {
		return nil
	}
	n.Send(ctx, fmt.Sprintf("ИИ-бюджет: потрачено $%.2f из $%.0f за месяц (%d%%)", s.Spent, s.Cap, level))
	return st.SetSetting(ctx, key, strconv.Itoa(level))
}
