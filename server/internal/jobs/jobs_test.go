package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/riverqueue/river"

	"github.com/defaustok/humanhistory/server/internal/briefing"
	"github.com/defaustok/humanhistory/server/internal/explain"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

func TestAlertLevel(t *testing.T) {
	for _, c := range []struct {
		spent, budget float64
		want          int
	}{{0, 300, 0}, {149, 300, 0}, {150, 300, 50}, {250, 300, 80}, {290, 300, 95}, {400, 300, 95}, {10, 0, 0}} {
		if got := AlertLevel(c.spent, c.budget); got != c.want {
			t.Errorf("AlertLevel(%v, %v) = %d, want %d", c.spent, c.budget, got, c.want)
		}
	}
}

func TestSchedules(t *testing.T) {
	if n := len(Schedules(false, 15*time.Minute, 2*time.Hour)); n != 5 {
		t.Fatalf("without ingestion: %d schedules", n)
	}
	if n := len(Schedules(true, 15*time.Minute, 2*time.Hour)); n != 8 {
		t.Fatalf("with ingestion: %d schedules", n)
	}
}

func TestDeepFailure(t *testing.T) {
	var snooze *river.JobSnoozeError
	if err := deepFailure(fmt.Errorf("story 1: %w", llm.ErrDeferred)); !errors.As(err, &snooze) || snooze.Duration <= 0 || snooze.Duration > 24*time.Hour {
		t.Fatalf("deferred work waits for the next UTC day: %v", err)
	}
	var cancel *river.JobCancelError
	for _, err := range []error{explain.ErrNoMaterial, explain.ErrUnusable, briefing.ErrTooFew, briefing.ErrUnusable, llm.ErrRefused, store.ErrNotFound} {
		if !errors.As(deepFailure(err), &cancel) {
			t.Errorf("%v is not retried", err)
		}
	}
	if err := errors.New("timeout"); deepFailure(err) != err {
		t.Fatal("transient errors are retried")
	}
}

func quiet() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func addStory(t *testing.T, st *store.Store, event string) {
	t.Helper()
	an, _ := json.Marshal(feed.Analysis{Title: "Story " + event, Summary: "S.", Facts: []string{"f"}, Why: "w", Kind: "news"})
	var id int64
	if err := st.Pool.QueryRow(context.Background(), `INSERT INTO stories (event_uri, article_count, source_count, topics, significance,
		analysis, analyzed_at, analyzed_article_count, last_seen) VALUES ($1, 2, 2, '{world}', 60, $2, now(), 2, now()) RETURNING id`,
		event, an).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Pool.Exec(context.Background(), `INSERT INTO articles (uri, url, title, lang, source_uri, source_title, published_at, story_id)
		VALUES ($1, 'https://dw.com/x', 'x', 'eng', 'dw.com', 'DW', now(), $2)`, event+"-a", id); err != nil {
		t.Fatal(err)
	}
}

func TestQueueRefreshRules(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	rc, err := NewInsertOnly(st.Pool, quiet())
	if err != nil {
		t.Fatal(err)
	}
	userID, _ := testdb.User(t, st, "q@example.com", true)
	profiles := &profile.Repo{Pool: st.Pool}
	q := &Queue{Client: rc, Pool: st.Pool, Profiles: profiles, Budget: &feed.Budget{Store: st, DailyCapUSD: 0.03}}

	if s, err := q.Refresh(ctx, userID, 0, "button"); err != nil || s != StatusFresh {
		t.Fatalf("empty: %q %v", s, err)
	}
	addStory(t, st, "e1")
	if s, err := q.Refresh(ctx, userID, 0, "button"); err != nil || s != StatusQueued {
		t.Fatalf("new story: %q %v", s, err)
	}
	if ok, _ := q.Refreshing(ctx, userID); !ok {
		t.Fatal("refreshing expected")
	}
	if s, _ := q.Refresh(ctx, userID, 0, "button"); s != StatusRunning {
		t.Fatalf("second: %q", s)
	}
	// A finished job no longer blocks; the open rule respects the gap.
	if _, err := st.Pool.Exec(ctx, `UPDATE river_job SET state = 'completed', finalized_at = now() WHERE kind = 'curate_user'`); err != nil {
		t.Fatal(err)
	}
	if err := profiles.SetRefreshed(ctx, userID, time.Now()); err != nil {
		t.Fatal(err)
	}
	if s, _ := q.Refresh(ctx, userID, OpenGap, "open"); s != StatusFresh {
		t.Fatalf("within gap: %q", s)
	}
	if s, _ := q.Refresh(ctx, userID, 0, "button"); s != StatusFresh {
		t.Fatalf("nothing analyzed since the refresh: %q", s)
	}
	addStory(t, st, "e2")
	if err := st.RecordCall(ctx, store.LLMCall{UserID: userID, Stage: "curate", Model: "m", CostUSD: 0.04}); err != nil {
		t.Fatal(err)
	}
	if s, _ := q.Refresh(ctx, userID, 0, "button"); s != StatusLimit {
		t.Fatalf("over budget: %q", s)
	}
	other, _ := testdb.User(t, st, "new@example.com", false)
	if _, err := q.Refresh(ctx, other, 0, "button"); err != feed.ErrNotOnboarded {
		t.Fatalf("not onboarded: %v", err)
	}
}

func TestQueueExplainRaisesPriority(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	rc, err := NewInsertOnly(st.Pool, quiet())
	if err != nil {
		t.Fatal(err)
	}
	q := &Queue{Client: rc, Pool: st.Pool}
	addStory(t, st, "e1")
	var storyID int64
	_ = st.Pool.QueryRow(ctx, `SELECT id FROM stories WHERE event_uri = 'e1'`).Scan(&storyID)
	if err := q.Explain(ctx, storyID, PriorityNormal); err != nil {
		t.Fatal(err)
	}
	if err := q.Explain(ctx, storyID, PriorityReader); err != nil {
		t.Fatal(err)
	}
	var jobs, prio int
	var requested bool
	if err := st.Pool.QueryRow(ctx, `SELECT count(*), min(priority), (SELECT explain_requested_at IS NOT NULL FROM stories WHERE id = $1)
		FROM river_job WHERE kind = 'explain_story'`, storyID).Scan(&jobs, &prio, &requested); err != nil {
		t.Fatal(err)
	}
	if jobs != 1 || prio != PriorityReader || !requested {
		t.Fatalf("jobs %d priority %d requested %v", jobs, prio, requested)
	}
}

// fakeLLM picks every story it is shown, as the top pick, and fails any other call.
type fakeLLM struct{}

func (fakeLLM) JSON(_ context.Context, call llm.Call, out any) error {
	if call.Stage != "curate" {
		return fmt.Errorf("unexpected %s call", call.Stage)
	}
	var picks []map[string]any
	for _, line := range strings.Split(call.User, "\n") {
		var id int64
		if n, _ := fmt.Sscanf(line, `<story id="%d"`, &id); n == 1 {
			picks = append(picks, map[string]any{"story_id": id, "interest_id": 0, "headline": "H", "bottom_line": "B.", "for_you": "F.", "priority": "top"})
		}
	}
	b, _ := json.Marshal(map[string]any{"picks": picks})
	return json.Unmarshal(b, out)
}

// TestWorkerCuratesWhileDeepBudgetIsSpent: with today's deep budget used up, curation still writes the cards, and
// the explain job it asks for waits for the next UTC day without calling the model.
func TestWorkerCuratesWhileDeepBudgetIsSpent(t *testing.T) {
	st := testdb.New(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	log := quiet()
	profiles := &profile.Repo{Pool: st.Pool}
	gov := &llm.Governor{Store: st, MonthlyCap: 300}
	budget := &feed.Budget{Store: st, DailyCapUSD: 0.03, Gov: gov}
	deep := &llm.DeepBudget{Store: st, DailyCap: 1, Gov: gov}
	d := &Deps{
		Store: st, Log: log, Notify: &notify.Notifier{Log: log}, Gov: gov, Profiles: profiles, Budget: budget,
		Curator:   &feed.Curator{Store: st, Profiles: profiles, LLM: fakeLLM{}, Model: "m", Budget: budget, Log: log},
		Explainer: &explain.Writer{Pool: st.Pool, LLM: fakeLLM{}, Model: "claude-opus-5-5", Budget: deep, Log: log},
	}
	if err := st.RecordCall(ctx, store.LLMCall{Stage: "briefing", Model: "claude-opus-5-5", CostUSD: 1.2}); err != nil {
		t.Fatal(err)
	}
	client, err := NewWorkerClient(d)
	if err != nil {
		t.Fatal(err)
	}
	done, stop := client.Subscribe(river.EventKindJobCompleted, river.EventKindJobFailed, river.EventKindJobCancelled,
		river.EventKindJobSnoozed)
	defer stop()
	if err := client.Start(ctx); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = client.Stop(context.Background()) }()

	userID, _ := testdb.User(t, st, "w@example.com", true)
	addStory(t, st, "e1")
	q := &Queue{Client: client, Pool: st.Pool, Profiles: profiles, Budget: budget}
	if s, err := q.Refresh(ctx, userID, 0, "button"); err != nil || s != StatusQueued {
		t.Fatalf("refresh: %q %v", s, err)
	}
	for curated := false; ; {
		select {
		case ev := <-done:
			switch ev.Job.Kind {
			case "curate_user":
				if ev.Kind != river.EventKindJobCompleted {
					t.Fatalf("curate job %s: %v", ev.Kind, ev.Job.Errors)
				}
				var n int
				_ = st.Pool.QueryRow(ctx, `SELECT count(*) FROM feed_items WHERE user_id = $1`, userID).Scan(&n)
				if n != 1 {
					t.Fatalf("feed items = %d", n)
				}
				if ok, _ := q.Refreshing(ctx, userID); ok {
					t.Fatal("still refreshing after completion")
				}
				curated = true
			case "explain_story":
				if ev.Kind != river.EventKindJobSnoozed || !curated {
					t.Fatalf("explain job %s: %v", ev.Kind, ev.Job.Errors)
				}
				if ev.Job.Priority != PriorityTop || !ev.Job.ScheduledAt.After(time.Now().Add(llm.UntilTomorrow(time.Now())-time.Minute)) {
					t.Fatalf("explain job priority %d, scheduled %s", ev.Job.Priority, ev.Job.ScheduledAt)
				}
				return
			}
		case <-ctx.Done():
			t.Fatal("timed out waiting for the jobs")
		}
	}
}
