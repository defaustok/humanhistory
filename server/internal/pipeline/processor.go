// Package pipeline runs a day through collect → brief → finalize → write → publish,
// synchronously for live days and through Message Batches for backfill.
package pipeline

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/defaustok/humanhistory/server/internal/brief"
	"github.com/defaustok/humanhistory/server/internal/cluster"
	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/day"
	"github.com/defaustok/humanhistory/server/internal/dossier"
	"github.com/defaustok/humanhistory/server/internal/httpx"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/publish"
	"github.com/defaustok/humanhistory/server/internal/research"
	"github.com/defaustok/humanhistory/server/internal/sources/gdelt"
	"github.com/defaustok/humanhistory/server/internal/sources/hn"
	"github.com/defaustok/humanhistory/server/internal/sources/publisher"
	"github.com/defaustok/humanhistory/server/internal/sources/wiki"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/writer"
)

// Processor holds every dependency of the pipeline.
type Processor struct {
	Cfg    config.Config
	Store  *store.Store
	Wiki   *wiki.Client
	GDELT  *gdelt.Client
	HN     *hn.Client
	Pub    *publisher.Fetcher
	LLM    *llm.Client
	Gov    *llm.Governor
	Reval  *publish.Revalidator
	Notify *notify.Notifier
	Log    *slog.Logger
}

// ---------- collect ----------

// Collect gathers all sources for a day and stores stories (status → collected).
func (p *Processor) Collect(ctx context.Context, d time.Time) error {
	t0 := time.Now()
	log := p.Log.With("day", day.Format(d), "step", "collect")
	items, err := p.Wiki.CurrentEvents(ctx, d)
	if err != nil && !errors.Is(err, wiki.ErrMissing) {
		return fmt.Errorf("current events: %w", err)
	}
	seeds := cluster.FromEvents(items)

	spikes, err := p.spikes(ctx, d)
	if err != nil {
		log.Warn("pageviews unavailable", "err", err)
	}
	seeds = cluster.AttachSpikes(seeds, spikes)

	hnStories, err := p.HN.Top(ctx, d, 15)
	if err != nil {
		log.Warn("hn unavailable", "err", err)
	}
	cluster.AttachHN(seeds, hnStories)

	var gsum cluster.GDELTSummary
	if p.Cfg.GDELTEnabled {
		docs, err := p.GDELT.DayURLs(ctx, d)
		if err != nil {
			log.Warn("gdelt unavailable", "err", err)
		} else {
			gsum = cluster.AttachGDELT(seeds, docs, publisher.Tier, func(dom string) bool {
				return !publisher.Denied(dom) && !publisher.Paywalled(dom)
			})
		}
	}
	for _, s := range seeds {
		s.Prelim = cluster.PrelimScore(s)
	}
	sort.SliceStable(seeds, func(i, j int) bool { return seeds[i].Prelim > seeds[j].Prelim })

	var col store.Collection
	for _, it := range items {
		col.Events = append(col.Events, store.Event{Position: it.Position, Section: it.Section, Topic: it.Topic,
			TopicPath: it.TopicPath, Text: it.Text, WikiTitles: it.WikiTitles, CitedURLs: it.CitedURLs})
	}
	col.Documents = append(col.Documents, p.wikiDocs(ctx, d, seeds)...)
	col.Documents = append(col.Documents, p.publisherDocs(ctx, d, seeds)...)

	for i, sp := range spikes {
		col.Signals = append(col.Signals, store.Signal{Kind: "pageview_spike", Rank: i + 1, Payload: sp})
	}
	for i, h := range hnStories {
		col.Signals = append(col.Signals, store.Signal{Kind: "hn_story", Rank: i + 1, Payload: h})
	}
	if gsum.URLs > 0 {
		col.Signals = append(col.Signals, store.Signal{Kind: "gdelt_summary", Payload: gsum})
	}
	for _, s := range seeds {
		col.Stories = append(col.Stories, store.Story{
			Key: s.Key, Label: s.Label, Section: s.Section, Origin: s.Origin, WikiTitles: s.WikiTitles,
			Coverage: s.Coverage, Score: s.Prelim, EventPositions: s.EventPositions, DocRefs: s.DocRefs,
		})
	}
	if err := p.Store.ReplaceCollection(ctx, d, col); err != nil {
		return fmt.Errorf("store collection: %w", err)
	}
	ok := 0
	for _, doc := range col.Documents {
		if doc.FetchStatus == "ok" {
			ok++
		}
	}
	log.Info("collected", "events", len(items), "stories", len(seeds), "docs_ok", ok, "docs", len(col.Documents),
		"spikes", len(spikes), "hn", len(hnStories), "gdelt_urls", gsum.URLs, "gdelt_matched", gsum.Matched, "took", time.Since(t0).Round(time.Second))
	return nil
}

func (p *Processor) pageviews(ctx context.Context, d time.Time) ([]wiki.PageView, error) {
	if raw, ok, err := p.Store.GetPageviewsTop(ctx, d); err == nil && ok {
		var pv []wiki.PageView
		if json.Unmarshal(raw, &pv) == nil && len(pv) > 0 {
			return pv, nil
		}
	}
	pv, err := p.Wiki.PageviewsTop(ctx, d)
	if err != nil {
		return nil, err
	}
	if err := p.Store.PutPageviewsTop(ctx, d, pv); err != nil {
		p.Log.Warn("cache pageviews", "err", err)
	}
	return pv, nil
}

func (p *Processor) spikes(ctx context.Context, d time.Time) ([]cluster.Spike, error) {
	today, err := p.pageviews(ctx, d)
	if err != nil {
		return nil, err
	}
	var prev [][]wiki.PageView
	for i := 1; i <= 7; i++ {
		pv, err := p.pageviews(ctx, d.AddDate(0, 0, -i))
		if err == nil {
			prev = append(prev, pv)
		}
	}
	return cluster.Spikes(today, prev, 25), nil
}

// wikiDocs fetches each story's key articles as they stood at the end of the day.
func (p *Processor) wikiDocs(ctx context.Context, d time.Time, seeds []*cluster.Seed) []store.Document {
	type job struct {
		title string
		query string
	}
	var jobs []job
	seen := map[string]bool{}
	for rank, s := range seeds {
		per := 2
		if rank < 25 {
			per = 3
		}
		if s.Origin == "pageviews" {
			per = 1
			if rank >= 40 {
				continue
			}
		}
		for i, t := range s.WikiTitles {
			if i >= per || len(jobs) >= 80 {
				break
			}
			k := strings.ToLower(t)
			if !seen[k] {
				seen[k] = true
				jobs = append(jobs, job{t, s.Query()})
			}
		}
	}
	end := day.End(d)
	results := parallel(ctx, 3, jobs, func(ctx context.Context, j job) *store.Document {
		rev, err := p.Wiki.RevisionAsOf(ctx, j.title, end)
		if err != nil { // missing ⇒ the article did not exist yet that day (no hindsight)
			return nil
		}
		paras, err := p.Wiki.RevisionParagraphs(ctx, rev.RevID)
		if err != nil || len(paras) == 0 {
			return nil
		}
		text := wiki.Excerpt(paras, j.query, 2, 700)
		return &store.Document{
			Ref: "wiki:" + strings.ToLower(j.title), Kind: "wikirev", URL: wiki.ArticleURL(rev.Title, rev.RevID),
			Title: rev.Title, Domain: "en.wikipedia.org", FetchStatus: "ok", Body: text, WordCount: len(strings.Fields(text)),
			Licence: "CC BY-SA 4.0", RevID: rev.RevID, Meta: map[string]any{"rev_timestamp": rev.Timestamp, "requested_title": j.title},
		}
	})
	var docs []store.Document
	for _, r := range results {
		if r != nil {
			docs = append(docs, *r)
		}
	}
	for _, s := range seeds {
		for _, t := range s.WikiTitles {
			ref := "wiki:" + strings.ToLower(t)
			for _, doc := range docs {
				if doc.Ref == ref {
					s.DocRefs = append(s.DocRefs, ref)
				}
			}
		}
	}
	return docs
}

// publisherDocs fetches press coverage for the top stories under the standard policy.
func (p *Processor) publisherDocs(ctx context.Context, d time.Time, seeds []*cluster.Seed) []store.Document {
	type job struct {
		url  string
		seed int
	}
	var jobs []job
	seen := map[string]bool{}
	for i, s := range seeds {
		if i >= 20 {
			break
		}
		cands := append([]string{}, s.CitedURLs...)
		if len(s.Coverage.SampleURLs) > 0 {
			cands = append(cands, s.Coverage.SampleURLs[:min(2, len(s.Coverage.SampleURLs))]...)
		}
		for _, u := range cands {
			if len(jobs) >= p.Cfg.PublisherMaxPerDay {
				break
			}
			if !seen[u] {
				seen[u] = true
				jobs = append(jobs, job{u, i})
			}
		}
	}
	results := parallel(ctx, 6, jobs, func(ctx context.Context, j job) *publisher.Result {
		r := p.Pub.Fetch(ctx, j.url, d)
		return &r
	})
	var docs []store.Document
	for i, r := range results {
		if r == nil {
			continue
		}
		ref := "pub:" + r.URL
		doc := store.Document{Ref: ref, Kind: r.Kind, URL: r.URL, Title: r.Title, Domain: r.Domain, FetchStatus: r.Status,
			WordCount: r.WordCount, Licence: "publisher", Meta: map[string]any{}}
		if r.Status == "ok" {
			doc.Body = r.Text
			seeds[jobs[i].seed].DocRefs = append(seeds[jobs[i].seed].DocRefs, ref)
		}
		if r.FinalURL != "" && r.FinalURL != r.URL {
			doc.Meta["final_url"] = r.FinalURL
		}
		if r.Err != "" {
			doc.Meta["error"] = truncate(r.Err, 300)
		}
		docs = append(docs, doc)
	}
	return docs
}

// ---------- brief / finalize ----------

// BriefSync writes Haiku briefs for every story (status → briefed).
func (p *Processor) BriefSync(ctx context.Context, d time.Time) error {
	data, err := p.Store.LoadDayData(ctx, d)
	if err != nil {
		return err
	}
	briefs, err := brief.Run(ctx, p.LLM, p.Cfg.BriefModel, d, data)
	if err != nil {
		return err
	}
	if err := p.Store.SaveBriefs(ctx, briefs); err != nil {
		return err
	}
	return p.Store.SetStatus(ctx, d, "briefed", "")
}

// Finalize ranks stories and builds the dossier (status → ready).
func (p *Processor) Finalize(ctx context.Context, d time.Time) error {
	data, err := p.Store.LoadDayData(ctx, d)
	if err != nil {
		return err
	}
	ups := make([]store.RankUpdate, len(data.Stories))
	for i, st := range data.Stories {
		ups[i] = store.RankUpdate{ID: st.ID, Score: cluster.FinalScore(st)}
	}
	sort.SliceStable(ups, func(i, j int) bool { return ups[i].Score > ups[j].Score })
	rank := map[int64]int{}
	for i := range ups {
		ups[i].Rank = i + 1
		rank[ups[i].ID] = i + 1
	}
	if err := p.Store.SaveRanking(ctx, ups); err != nil {
		return err
	}
	for i := range data.Stories {
		data.Stories[i].Rank = rank[data.Stories[i].ID]
	}
	recent, err := p.Store.RecentLabels(ctx, d, 7, 5)
	if err != nil {
		return err
	}
	ds, tokens := dossier.Build(d, data, recent, signalLines(data), dossier.DefaultBudget)
	return p.Store.SaveDossier(ctx, d, ds, tokens)
}

// ensureResearch runs the web research step once per day for recent days and stores the memo in the dossier.
// Failures never block the essay: the writer simply works from the dossier alone.
func (p *Processor) ensureResearch(ctx context.Context, d time.Time) {
	if !p.Cfg.ResearchEnabled || p.LLM == nil {
		return
	}
	age := int(time.Since(day.End(d)).Hours() / 24)
	if age > p.Cfg.ResearchMaxAgeDays {
		return // older days: search would surface later reporting (hindsight)
	}
	row, err := p.Store.GetDay(ctx, d)
	if err != nil {
		return
	}
	var ds dossier.Dossier
	if json.Unmarshal(row.Dossier, &ds) != nil || ds.ResearchDone {
		return
	}
	log := p.Log.With("day", day.Format(d), "step", "research")
	cutoff := day.End(d).Add(12 * time.Hour)
	if now := time.Now().UTC(); cutoff.After(now) {
		cutoff = now
	}
	t0 := time.Now()
	res, err := research.Run(ctx, p.LLM, ds, cutoff, research.Options{
		Model: p.Cfg.ResearchModel, MaxSearches: p.Cfg.ResearchMaxSearches, MaxFetches: p.Cfg.ResearchMaxFetches, MaxStories: 8,
	})
	if res.RequestID != "" {
		dd := d
		p.LLM.Record(ctx, &dd, "research", p.Cfg.ResearchModel, false, res.RequestID, res.Usage)
	}
	if err != nil {
		log.Warn("research failed; writing without it", "err", err)
	}
	srcs := make([]store.ResearchSource, 0, len(res.Sources))
	for _, s := range res.Sources {
		srcs = append(srcs, store.ResearchSource{URL: s.URL, Title: s.Title, Domain: httpx.Domain(s.URL)})
	}
	if err := p.Store.AddResearchSources(ctx, d, srcs); err != nil {
		log.Warn("store research sources", "err", err)
	}
	ds.Research, ds.ResearchDone = res.Memo, true
	if err := p.Store.SaveDossier(ctx, d, ds, dossier.EstimateTokens(ds.Render())); err != nil {
		log.Warn("save dossier with research", "err", err)
		return
	}
	log.Info("research done", "memo_words", len(strings.Fields(res.Memo)), "sources", len(srcs),
		"searches", res.Usage.WebSearches, "took", time.Since(t0).Round(time.Second))
}

func signalLines(data store.DayData) dossier.Signals {
	var sig dossier.Signals
	for _, raw := range data.Signals["pageview_spike"] {
		var sp cluster.Spike
		if json.Unmarshal(raw, &sp) == nil {
			sig.Spikes = append(sig.Spikes, fmt.Sprintf("%s — %s lookups (%.0f× the usual)", sp.Title, humanInt(sp.Views), sp.Ratio))
		}
	}
	for _, raw := range data.Signals["hn_story"] {
		var h hn.Story
		if json.Unmarshal(raw, &h) == nil && len(sig.HN) < 10 {
			sig.HN = append(sig.HN, fmt.Sprintf("%s (%d points)", h.Title, h.Points))
		}
	}
	return sig
}

// ---------- write ----------

// WriteSync writes, validates (one revision allowed) and stores the essay with the given final status.
func (p *Processor) WriteSync(ctx context.Context, d time.Time, finalStatus string) error {
	row, err := p.Store.GetDay(ctx, d)
	if err != nil {
		return err
	}
	var ds dossier.Dossier
	if err := json.Unmarshal(row.Dossier, &ds); err != nil {
		return fmt.Errorf("dossier: %w", err)
	}
	material := ds.Render()
	allowed := allowedRefs(ds)
	feedback := ""
	for attempt := 1; attempt <= 3; attempt++ {
		res, err := writer.Live(ctx, p.LLM, p.Cfg.WriterModel, material, feedback)
		if res.RequestID != "" {
			dd := d
			p.LLM.Record(ctx, &dd, "writer", llm.MaxPrice(p.Cfg.WriterModel, res.Model), false, res.RequestID, res.Usage)
		}
		if errors.Is(err, writer.ErrBadOutput) {
			p.Log.Warn("writer output unusable", "day", day.Format(d), "attempt", attempt, "err", err)
			feedback = "your previous reply was not a complete JSON object with every required field filled in"
			continue
		}
		if err != nil {
			return err
		}
		problems := writer.Validate(res.Output, allowed)
		if len(problems) == 0 {
			return p.saveEssay(ctx, d, res.Output, res.Model, finalStatus)
		}
		feedback = strings.Join(problems, "; ")
		p.Log.Warn("essay failed validation", "day", day.Format(d), "attempt", attempt, "problems", feedback)
	}
	return fmt.Errorf("essay failed after 3 attempts: %s", feedback)
}

func (p *Processor) saveEssay(ctx context.Context, d time.Time, o writer.Output, model, status string) error {
	if err := p.Store.SaveEssay(ctx, d, store.Essay{
		Title: o.Title, Summary: o.Summary, Essay: o.Essay, Tags: o.Tags, Significance: o.Significance,
		SignificanceRationale: o.SignificanceRationale, QuietDay: o.QuietDay, StoryRefs: o.StoryRefs,
		WriterModel: model, PromptVersion: p.Cfg.PromptVersion,
	}, status); err != nil {
		return err
	}
	if status == "published" {
		p.Revalidate(ctx, d)
	}
	return nil
}

// Revalidate refreshes the web cache for d and its published neighbours (whose prev/next links change).
func (p *Processor) Revalidate(ctx context.Context, d time.Time) {
	var ns []string
	if prev, next, err := p.Store.Neighbors(ctx, d); err == nil {
		for _, t := range []*time.Time{prev, next} {
			if t != nil {
				ns = append(ns, day.Format(t.UTC()))
			}
		}
	}
	if err := p.Reval.Day(ctx, day.Format(d), ns...); err != nil {
		p.Log.Warn("revalidate failed", "day", day.Format(d), "err", err)
	}
}

func allowedRefs(ds dossier.Dossier) map[int64]bool {
	m := map[int64]bool{}
	for _, s := range ds.Stories {
		m[s.ID] = true
	}
	return m
}

// ---------- full synchronous run ----------

// RunSync advances a day through every remaining step. finalStatus is "published" or "draft".
func (p *Processor) RunSync(ctx context.Context, d time.Time, mode, finalStatus string) error {
	if err := p.Store.UpsertDay(ctx, d, mode); err != nil {
		return err
	}
	for {
		row, err := p.Store.GetDay(ctx, d)
		if err != nil {
			return err
		}
		var stepErr error
		switch row.Status {
		case "pending", "collecting", "failed", "briefing":
			stepErr = wrap("collect", p.Collect(ctx, d))
		case "collected":
			stepErr = wrap("brief", p.BriefSync(ctx, d))
		case "briefed":
			stepErr = wrap("finalize", p.Finalize(ctx, d))
		case "ready", "writing":
			p.ensureResearch(ctx, d)
			stepErr = wrap("write", p.WriteSync(ctx, d, finalStatus))
		case "draft":
			if finalStatus == "draft" {
				return nil
			}
			stepErr = wrap("write", p.WriteSync(ctx, d, finalStatus))
		case "published":
			return nil
		default:
			return fmt.Errorf("unknown status %q", row.Status)
		}
		if stepErr != nil {
			_ = p.Store.SetStatus(ctx, d, row.Status, stepErr.Error()) // keep progress, record the error
			return stepErr
		}
		if row.Status == "draft" {
			return nil
		}
	}
}

func wrap(step string, err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("%s: %w", step, err)
}

// ---------- helpers ----------

func parallel[J any, R any](ctx context.Context, workers int, jobs []J, fn func(context.Context, J) *R) []*R {
	out := make([]*R, len(jobs))
	idx := make(chan int)
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range idx {
				if ctx.Err() != nil {
					continue
				}
				out[i] = fn(ctx, jobs[i])
			}
		}()
	}
	for i := range jobs {
		idx <- i
	}
	close(idx)
	wg.Wait()
	return out
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}

func humanInt(n int) string {
	switch {
	case n >= 1_000_000:
		return fmt.Sprintf("%.1fM", float64(n)/1e6)
	case n >= 1000:
		return fmt.Sprintf("%dk", n/1000)
	}
	return fmt.Sprint(n)
}
