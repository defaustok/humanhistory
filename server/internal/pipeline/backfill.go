package pipeline

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"

	"github.com/defaustok/humanhistory/server/internal/brief"
	"github.com/defaustok/humanhistory/server/internal/day"
	"github.com/defaustok/humanhistory/server/internal/dossier"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/writer"
)

const settingPaused = "backfill_paused"

// BackfillEnabled reports whether backfill should run now (config flag and not paused by admin).
func (p *Processor) BackfillEnabled(ctx context.Context) bool {
	return p.Cfg.BackfillEnabled && p.Store.GetSetting(ctx, settingPaused, "false") != "true"
}

// SubmitBriefBatch sends briefs for up to maxDays collected backfill days as one Message Batch.
func (p *Processor) SubmitBriefBatch(ctx context.Context, maxDays int) (int, error) {
	days, err := p.Store.ClaimDays(ctx, "collected", "briefing", "backfill", maxDays)
	if err != nil || len(days) == 0 {
		return 0, err
	}
	var reqs []anthropic.MessageBatchNewParamsRequest
	for _, d := range days {
		data, err := p.Store.LoadDayData(ctx, d)
		if err != nil {
			return 0, err
		}
		if len(data.Stories) == 0 {
			_ = p.Store.SetStatus(ctx, d, "briefed", "")
			continue
		}
		for i, chunk := range brief.Chunks(data.Stories) {
			reqs = append(reqs, anthropic.MessageBatchNewParamsRequest{
				CustomID: fmt.Sprintf("brief_%s_%d", day.Format(d), i),
				Params:   brief.BatchParams(p.Cfg.BriefModel, brief.Material(d, data, chunk)),
			})
		}
	}
	if len(reqs) == 0 {
		return 0, nil
	}
	b, err := p.LLM.API.Messages.Batches.New(ctx, anthropic.MessageBatchNewParams{Requests: reqs})
	if err != nil {
		for _, d := range days {
			_ = p.Store.SetStatus(ctx, d, "collected", "brief batch submit: "+err.Error())
		}
		return 0, err
	}
	est := 0.0015 * float64(len(reqs))
	if err := p.Store.InsertBatch(ctx, store.Batch{ID: b.ID, Kind: "brief", Days: days, EstCostUSD: est, RequestCount: len(reqs)}); err != nil {
		return 0, err
	}
	p.Log.Info("brief batch submitted", "batch", b.ID, "days", len(days), "requests", len(reqs))
	return len(days), nil
}

// EstBackfillDayCost is the expected cost of writing one backfill day in batch mode.
func (p *Processor) EstBackfillDayCost(ctx context.Context) float64 {
	avg, err := p.Store.AvgCostPerDay(ctx, "backfill", 30)
	if err != nil || avg <= 0 {
		return 0.40
	}
	return math.Max(avg, 0.15)
}

// SubmitWriterBatch writes as many ready backfill days (newest first) as the budget allows.
func (p *Processor) SubmitWriterBatch(ctx context.Context, now time.Time, maxDays int) (int, error) {
	st, err := p.Gov.Status(ctx, now)
	if err != nil {
		return 0, err
	}
	per := p.EstBackfillDayCost(ctx)
	n := int(st.BackfillAvailable / per)
	if n > maxDays {
		n = maxDays
	}
	if n <= 0 {
		return 0, nil
	}
	days, err := p.Store.ClaimDays(ctx, "ready", "writing", "backfill", n)
	if err != nil || len(days) == 0 {
		return 0, err
	}
	var reqs []anthropic.MessageBatchNewParamsRequest
	for _, d := range days {
		row, err := p.Store.GetDay(ctx, d)
		if err != nil {
			return 0, err
		}
		var ds dossier.Dossier
		if err := json.Unmarshal(row.Dossier, &ds); err != nil {
			_ = p.Store.SetStatus(ctx, d, "briefed", "bad dossier: "+err.Error())
			continue
		}
		reqs = append(reqs, anthropic.MessageBatchNewParamsRequest{
			CustomID: "write_" + day.Format(d),
			Params:   writer.BatchParams(p.Cfg.WriterModel, ds.Render()),
		})
	}
	if len(reqs) == 0 {
		return 0, nil
	}
	b, err := p.LLM.API.Messages.Batches.New(ctx, anthropic.MessageBatchNewParams{Requests: reqs})
	if err != nil {
		for _, d := range days {
			_ = p.Store.SetStatus(ctx, d, "ready", "writer batch submit: "+err.Error())
		}
		return 0, err
	}
	if err := p.Store.InsertBatch(ctx, store.Batch{ID: b.ID, Kind: "writer", Days: days, EstCostUSD: per * float64(len(reqs)), RequestCount: len(reqs)}); err != nil {
		return 0, err
	}
	p.Log.Info("writer batch submitted", "batch", b.ID, "days", len(reqs), "est_usd", per*float64(len(reqs)), "available_usd", st.BackfillAvailable)
	return len(reqs), nil
}

// PollBatches ingests every finished batch.
func (p *Processor) PollBatches(ctx context.Context) error {
	batches, err := p.Store.InProgressBatches(ctx)
	if err != nil {
		return err
	}
	for _, b := range batches {
		mb, err := p.LLM.API.Messages.Batches.Get(ctx, b.ID, anthropic.MessageBatchGetParams{})
		if err != nil {
			p.Log.Warn("batch get", "batch", b.ID, "err", err)
			continue
		}
		if mb.ProcessingStatus != anthropic.MessageBatchProcessingStatusEnded {
			if time.Since(b.CreatedAt) > 26*time.Hour {
				p.Notify.Send(ctx, fmt.Sprintf("batch %s (%s) still not ended after 26h", b.ID, b.Kind))
			}
			continue
		}
		if err := p.ingest(ctx, b); err != nil {
			p.Log.Error("batch ingest", "batch", b.ID, "err", err)
			continue
		}
		if err := p.Store.MarkBatch(ctx, b.ID, "ingested"); err != nil {
			return err
		}
	}
	return nil
}

func (p *Processor) ingest(ctx context.Context, b store.Batch) error {
	stream := p.LLM.API.Messages.Batches.ResultsStreaming(ctx, b.ID, anthropic.MessageBatchResultsParams{})
	briefsByDay := map[string]map[int64]store.Brief{}
	failedDay := map[string]string{}
	seenDay := map[string]bool{}
	for stream.Next() {
		r := stream.Current()
		kind, dstr, ok := parseCustomID(r.CustomID)
		if !ok {
			continue
		}
		seenDay[dstr] = true
		d, _ := day.Parse(dstr)
		res := r.Result
		if res.Type != "succeeded" {
			failedDay[dstr] = "batch result " + res.Type
			continue
		}
		msg := res.AsSucceeded().Message
		dd := d
		stage := "brief"
		if kind == "write" {
			stage = "writer"
		}
		p.LLM.Record(ctx, &dd, stage, string(msg.Model), true, msg.ID, brief.Usage(msg.Usage))
		switch kind {
		case "brief":
			got, err := brief.Parse(&msg)
			if err != nil {
				failedDay[dstr] = err.Error()
				continue
			}
			if briefsByDay[dstr] == nil {
				briefsByDay[dstr] = map[int64]store.Brief{}
			}
			for k, v := range got {
				briefsByDay[dstr][k] = v
			}
		case "write":
			p.ingestEssay(ctx, d, msg)
		}
	}
	if err := stream.Err(); err != nil {
		return err
	}
	if b.Kind == "brief" {
		for _, d := range b.Days {
			ds := day.Format(d)
			if msg, bad := failedDay[ds]; bad || !seenDay[ds] {
				if msg == "" {
					msg = "missing from batch results"
				}
				_ = p.Store.SetStatus(ctx, d, "collected", "brief: "+msg)
				continue
			}
			if err := p.Store.SaveBriefs(ctx, briefsByDay[ds]); err != nil {
				return err
			}
			if err := p.Finalize(ctx, d); err != nil {
				_ = p.Store.SetStatus(ctx, d, "briefed", "finalize: "+err.Error())
			}
		}
	} else {
		for _, d := range b.Days {
			ds := day.Format(d)
			if msg, bad := failedDay[ds]; bad || !seenDay[ds] {
				if msg == "" {
					msg = "missing from batch results"
				}
				_ = p.Store.SetStatus(ctx, d, "ready", "write: "+msg)
			}
		}
	}
	return nil
}

// ingestEssay validates a batch essay; invalid or refused essays are retried live (with fallbacks).
func (p *Processor) ingestEssay(ctx context.Context, d time.Time, msg anthropic.Message) {
	row, err := p.Store.GetDay(ctx, d)
	if err != nil {
		return
	}
	var ds dossier.Dossier
	_ = json.Unmarshal(row.Dossier, &ds)
	out, err := writer.FromBatchMessage(msg)
	var problems []string
	if err == nil {
		problems = writer.Validate(out, allowedRefs(ds))
	}
	if err == nil && len(problems) == 0 {
		if err := p.saveEssay(ctx, d, out, string(msg.Model), "published"); err != nil {
			p.Log.Error("save essay", "day", day.Format(d), "err", err)
		}
		return
	}
	reason := strings.Join(problems, "; ")
	var ref *writer.RefusalError
	if errors.As(err, &ref) || err != nil {
		reason = err.Error()
	}
	p.Log.Warn("batch essay rejected, retrying live", "day", day.Format(d), "reason", reason)
	if err := p.WriteSync(ctx, d, "published"); err != nil {
		_ = p.Store.SetStatus(ctx, d, "failed", "write: "+err.Error())
		p.Notify.Send(ctx, fmt.Sprintf("backfill day %s failed: %v", day.Format(d), err))
	}
}

func parseCustomID(id string) (kind, date string, ok bool) {
	parts := strings.Split(id, "_")
	if len(parts) < 2 {
		return "", "", false
	}
	return parts[0], parts[1], true
}

// BudgetAlerts notifies once per month when spend crosses 50/80/95% of the cap.
func (p *Processor) BudgetAlerts(ctx context.Context, now time.Time) {
	st, err := p.Gov.Status(ctx, now)
	if err != nil || st.Cap <= 0 {
		return
	}
	key := "budget_alert_" + now.Format("2006-01")
	last, _ := strconv.Atoi(p.Store.GetSetting(ctx, key, "0"))
	pct := (st.Spent / st.Cap) * 100
	for _, lvl := range []int{95, 80, 50} {
		if pct >= float64(lvl) {
			if lvl > last {
				p.Notify.Send(ctx, fmt.Sprintf("AI spend at %.0f%% of $%.0f this month ($%.2f)", pct, st.Cap, st.Spent))
				_ = p.Store.SetSetting(ctx, key, strconv.Itoa(lvl))
			}
			return
		}
	}
}
