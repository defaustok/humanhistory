package briefing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"regexp"
	"strconv"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

// fakeLLM cites every story it was given across two forces.
type fakeLLM struct {
	calls int
	last  llm.Call
}

var storyID = regexp.MustCompile(`<story id="(\d+)"`)

func (f *fakeLLM) JSON(_ context.Context, call llm.Call, out any) error {
	f.calls++
	f.last = call
	var ids []int64
	for _, m := range storyID.FindAllStringSubmatch(call.User, -1) {
		id, _ := strconv.ParseInt(m[1], 10, 64)
		ids = append(ids, id)
	}
	b, _ := json.Marshal(feed.Briefing{Summary: "Where it stands.", Forces: []feed.Force{
		{Title: "First", Explanation: "E.", Trend: "rising", StoryIDs: ids[:1]},
		{Title: "Second", Explanation: "E.", Trend: "steady", StoryIDs: ids[1:]},
	}})
	return json.Unmarshal(b, out)
}

type budget bool

func (b budget) Allow(context.Context) (bool, error) { return bool(b), nil }

func addStory(t *testing.T, st *store.Store, title string, topics []string, entities []string, sig int, age time.Duration) int64 {
	t.Helper()
	an, _ := json.Marshal(feed.Analysis{Title: title, Summary: title + ".", Kind: "news"})
	if entities == nil {
		entities = []string{}
	}
	var id int64
	if err := st.Pool.QueryRow(context.Background(), `INSERT INTO stories (event_uri, topics, entities, significance, analysis, analyzed_at, last_seen)
		VALUES ($1, $2, $3, $4, $5, now() - $6::interval, now() - $6::interval) RETURNING id`,
		fmt.Sprintf("b-%d", time.Now().UnixNano()), topics, entities, sig, an, fmt.Sprintf("%d seconds", int(age.Seconds()))).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestBriefTopicAndCustomScopes(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	userID, _ := testdb.User(t, st, "brief@example.com", true)
	f := &fakeLLM{}
	w := &Writer{Pool: st.Pool, LLM: f, Model: "claude-opus-5-5", Budget: budget(true), Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	now := time.Now().UTC()

	addStory(t, st, "Chip export rules tightened", []string{"ai"}, nil, 80, 50*time.Hour)
	addStory(t, st, "Lab releases model", []string{"ai"}, nil, 50, time.Hour)
	addStory(t, st, "AI coupon deals", []string{"ai"}, nil, 10, time.Hour) // trivial
	addStory(t, st, "Old AI news", []string{"ai"}, nil, 90, 80*time.Hour)  // outside the window
	addStory(t, st, "Football final", []string{"sports"}, nil, 90, time.Hour)

	if _, err := w.Brief(ctx, "topic:ai"); !errors.Is(err, ErrTooFew) || f.calls != 0 {
		t.Fatalf("two stories: %v (calls %d)", err, f.calls)
	}
	third := addStory(t, st, "Chip smuggling ring busted", []string{"ai", "law"}, nil, 60, 2*time.Hour)
	area, _ := Resolve(ctx, st.Pool, "topic:ai")
	cands, err := Candidates(ctx, st.Pool, area, now)
	if err != nil || len(cands) != 3 || cands[0].ID != third {
		t.Fatalf("candidates %v %v (the fresh 60 outranks the 50-hour-old 80)", cands, err)
	}

	w.Budget = budget(false)
	if _, err := w.Brief(ctx, "topic:ai"); !errors.Is(err, llm.ErrDeferred) {
		t.Fatalf("over budget: %v", err)
	}
	w.Budget = budget(true)
	if err := Requested(ctx, st.Pool, "topic:ai"); err != nil {
		t.Fatal(err)
	}
	s, err := w.Brief(ctx, "topic:ai")
	if err != nil {
		t.Fatal(err)
	}
	if s.Version != 1 || len(s.StoryIDs) != 3 || len(s.Content.Forces) != 2 || len(s.Content.StoryTitles) != 3 {
		t.Fatalf("briefing %+v", s)
	}
	if c := f.last; c.Stage != "briefing" || !c.Thinking || c.Effort != "medium" || !c.Fallback {
		t.Fatalf("deep call %+v", c)
	}
	var requested *time.Time
	_ = st.Pool.QueryRow(ctx, `SELECT requested_at FROM briefing_scopes WHERE scope = 'topic:ai'`).Scan(&requested)
	if requested != nil {
		t.Fatal("the request must end with the briefing")
	}

	// A custom interest matches stories by its label and keywords, whatever their topics.
	profiles := &profile.Repo{Pool: st.Pool}
	in, _, err := profiles.AddInterest(ctx, userID, "custom", "", "Formula 1")
	if err != nil {
		t.Fatal(err)
	}
	if err := profiles.SetInterestTerms(ctx, in.ID, []string{"grand prix"}, nil); err != nil {
		t.Fatal(err)
	}
	addStory(t, st, "Verstappen wins Formula 1 title", []string{"sports"}, nil, 60, time.Hour)
	addStory(t, st, "Abu Dhabi Grand Prix draws record crowd", []string{"sports"}, nil, 40, time.Hour)
	addStory(t, st, "Team principal resigns", []string{"sports"}, []string{"formula 1"}, 30, time.Hour)
	scope := Scope(in)
	area, err = Resolve(ctx, st.Pool, scope)
	if err != nil || area.Name != "Formula 1" {
		t.Fatalf("area %+v %v", area, err)
	}
	cands, _ = Candidates(ctx, st.Pool, area, now)
	if len(cands) != 3 {
		t.Fatalf("custom candidates %d", len(cands))
	}
	if _, err := w.Brief(ctx, scope); err != nil {
		t.Fatal(err)
	}
	if _, err := Resolve(ctx, st.Pool, "interest:999999"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("deleted interest: %v", err)
	}

	// Staleness: only viewed scopes, at most every 3 hours, after 2 new significant stories.
	if requested, err := Viewed(ctx, st.Pool, "topic:ai"); err != nil || requested != nil {
		t.Fatalf("viewing returns the open request: %v %v", requested, err)
	}
	due, err := DueScopes(ctx, st.Pool, now)
	if err != nil || len(due) != 0 {
		t.Fatalf("fresh briefing due: %v %v", due, err)
	}
	addStory(t, st, "Chip tariffs raised", []string{"ai"}, nil, 70, 0)
	addStory(t, st, "Data centre ban", []string{"ai"}, nil, 55, 0)
	if _, err := st.Pool.Exec(ctx, `UPDATE briefings SET created_at = now() - interval '4 hours'`); err != nil {
		t.Fatal(err)
	}
	if due, _ := DueScopes(ctx, st.Pool, now.Add(time.Minute)); fmt.Sprint(due) != "[topic:ai]" {
		t.Fatalf("due scopes %v (the Formula 1 scope was never viewed)", due)
	}
	if _, err := st.Pool.Exec(ctx, `UPDATE briefing_scopes SET last_viewed_at = now() - interval '25 hours'`); err != nil {
		t.Fatal(err)
	}
	if due, _ := DueScopes(ctx, st.Pool, now); len(due) != 0 {
		t.Fatalf("unviewed scopes refreshed: %v", due)
	}
}

func TestPruneKeepsFiveVersions(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	userID, _ := testdb.User(t, st, "prune@example.com", true)
	in, _, _ := (&profile.Repo{Pool: st.Pool}).AddInterest(ctx, userID, "custom", "", "Chess")
	for v := 1; v <= 7; v++ {
		for _, scope := range []string{"topic:ai", Scope(in)} {
			if _, err := st.Pool.Exec(ctx, `INSERT INTO briefings (scope, version, content) VALUES ($1, $2, '{}')`, scope, v); err != nil {
				t.Fatal(err)
			}
		}
	}
	if _, err := Viewed(ctx, st.Pool, Scope(in)); err != nil {
		t.Fatal(err)
	}
	if n, err := Prune(ctx, st.Pool); err != nil || n != 4 {
		t.Fatalf("pruned %d %v", n, err)
	}
	var lowest int
	_ = st.Pool.QueryRow(ctx, `SELECT min(version) FROM briefings WHERE scope = 'topic:ai'`).Scan(&lowest)
	if lowest != 3 {
		t.Fatalf("oldest kept version %d", lowest)
	}
	if _, err := st.Pool.Exec(ctx, `DELETE FROM interests WHERE id = $1`, in.ID); err != nil {
		t.Fatal(err)
	}
	if n, _ := Prune(ctx, st.Pool); n != 5 {
		t.Fatalf("a deleted interest's briefings go: %d", n)
	}
	var scopes int
	_ = st.Pool.QueryRow(ctx, `SELECT count(*) FROM briefing_scopes`).Scan(&scopes)
	if scopes != 0 {
		t.Fatal("a deleted interest's scope goes")
	}
}

func TestTargets(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	profiles := &profile.Repo{Pool: st.Pool}
	ru, _ := testdb.User(t, st, "ru@example.com", true)
	en, _ := testdb.User(t, st, "en@example.com", true)
	if _, err := st.Pool.Exec(ctx, `UPDATE profiles SET language = 'ru', style = 'simple' WHERE user_id = $1`, ru); err != nil {
		t.Fatal(err)
	}
	for _, u := range []string{ru, en} {
		if _, _, err := profiles.AddInterest(ctx, u, "topic", "ai", "AI"); err != nil {
			t.Fatal(err)
		}
	}
	chess, _, err := profiles.AddInterest(ctx, en, "custom", "", "Chess")
	if err != nil {
		t.Fatal(err)
	}
	if got, err := Targets(ctx, st.Pool, "topic:ai"); err != nil || fmt.Sprint(got) != "[{ru simple}]" {
		t.Fatalf("topic followers %v %v", got, err)
	}
	if got, err := Targets(ctx, st.Pool, Scope(chess)); err != nil || len(got) != 0 {
		t.Fatalf("an English owner reads the original: %v %v", got, err)
	}
}
