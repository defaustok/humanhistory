package feed

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

// insertStory adds an analyzed story with one article per source.
func insertStory(t *testing.T, st *store.Store, event, title string, topics []string, sig int, sources ...string) int64 {
	t.Helper()
	ctx := context.Background()
	an, _ := json.Marshal(Analysis{Title: title, Summary: title + ".", Facts: []string{"fact"}, Why: "why", Kind: "news"})
	var id int64
	if err := st.Pool.QueryRow(ctx, `INSERT INTO stories (event_uri, article_count, source_count, langs, topics, entities, countries,
		significance, analysis, analyzed_at, analyzed_article_count, last_seen)
		VALUES ($1, $2, $2, '{eng}', $3, '{}', '{}', $4, $5, now(), $2, now() - interval '1 hour') RETURNING id`,
		event, len(sources), topics, sig, an).Scan(&id); err != nil {
		t.Fatal(err)
	}
	for i, src := range sources {
		if _, err := st.Pool.Exec(ctx, `INSERT INTO articles (uri, url, title, lang, source_uri, source_title, source_rank, published_at, event_uri, story_id)
			VALUES ($1, $2, $3, 'eng', $4, $5, $6, now(), $7, $8)`,
			fmt.Sprintf("%s-%d", event, i), "https://www."+src+"/a", title, src, strings.ToUpper(src[:1])+src[1:], 100*(i+1), event, id); err != nil {
			t.Fatal(err)
		}
	}
	return id
}

type pickAll struct {
	calls int
	last  llm.Call
}

func (p *pickAll) JSON(_ context.Context, call llm.Call, out any) error {
	p.calls++
	p.last = call
	var picks []map[string]any
	for _, line := range strings.Split(call.User, "\n") {
		if strings.HasPrefix(line, `<story id="`) {
			var id int64
			_, _ = fmt.Sscanf(line, `<story id="%d"`, &id)
			picks = append(picks, map[string]any{"story_id": id, "interest_id": 0, "headline": fmt.Sprintf("Заголовок %d", id),
				"body": "Текст.", "focus": "Важно для вас.", "priority": "normal"})
		}
	}
	b, _ := json.Marshal(map[string]any{"picks": picks})
	return json.Unmarshal(b, out)
}

func TestCurateWritesCardsAndUpdateCards(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	userID, _ := testdb.User(t, st, "reader@example.com", true)
	profiles := &profile.Repo{Pool: st.Pool}
	in, _, err := profiles.AddInterest(ctx, userID, "topic", "space", "Space")
	if err != nil {
		t.Fatal(err)
	}
	s1 := insertStory(t, st, "e1", "Rocket reaches orbit", []string{"space"}, 50, "spacenews.com", "space.com")
	s2 := insertStory(t, st, "e2", "Summit ends", []string{"world"}, 80, "dw.com")

	fake := &pickAll{}
	c := &Curator{Store: st, Profiles: profiles, LLM: fake, Model: "claude-haiku-5-5", Log: log,
		Budget: &Budget{Store: st, DailyCapUSD: 0.03}}
	res, err := c.Curate(ctx, userID)
	if err != nil {
		t.Fatal(err)
	}
	if res.Candidates != 2 || res.Written != 2 || fake.last.UserID != userID || fake.last.Stage != "curate" {
		t.Fatalf("curate %+v call %+v", res, fake.last.Stage)
	}
	var interestID *int64
	var version int
	if err := st.Pool.QueryRow(ctx, `SELECT interest_id, version FROM feed_items WHERE story_id = $1`, s1).Scan(&interestID, &version); err != nil {
		t.Fatal(err)
	}
	if interestID == nil || *interestID != in.ID || version != 1 {
		t.Fatalf("interest fallback to the scored match: %v v%d", interestID, version)
	}

	// Nothing new: no AI call.
	fake.calls = 0
	if res, err := c.Curate(ctx, userID); err != nil || res.Candidates != 0 || fake.calls != 0 {
		t.Fatalf("second curate %+v calls %d err %v", res, fake.calls, err)
	}
	if ok, _ := HasNewCandidates(ctx, st.Pool, userID, nil, time.Now()); ok {
		t.Fatal("no new candidates expected")
	}

	// The summit story doubles with new facts: it comes back as an update card (version 2).
	an, _ := json.Marshal(Analysis{Title: "Summit ends with a deal", Summary: "Deal.", Facts: []string{"deal"}, NewFacts: []string{"a deal was signed"}, Kind: "update"})
	if _, err := st.Pool.Exec(ctx, `UPDATE stories SET article_count = 4, analyzed_article_count = 4, analysis = $2, analyzed_at = now() + interval '1 second' WHERE id = $1`, s2, an); err != nil {
		t.Fatal(err)
	}
	if ok, _ := HasNewCandidates(ctx, st.Pool, userID, nil, time.Now()); !ok {
		t.Fatal("update candidate expected")
	}
	res, err = c.Curate(ctx, userID)
	if err != nil || res.Written != 1 {
		t.Fatalf("update curate %+v %v", res, err)
	}
	if !strings.Contains(fake.last.User, `update="true"`) {
		t.Fatal("update not marked in the prompt")
	}
	if err := st.Pool.QueryRow(ctx, `SELECT max(version) FROM feed_items WHERE story_id = $1`, s2).Scan(&version); err != nil || version != 2 {
		t.Fatalf("update version %d %v", version, err)
	}

	// Daily budget: once today's spend reaches the cap, curation refuses.
	if err := st.RecordCall(ctx, store.LLMCall{UserID: userID, Stage: "curate", Model: "m", CostUSD: 0.05}); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Curate(ctx, userID); err != ErrBudget {
		t.Fatalf("budget: %v", err)
	}
}

func TestApplyDeltasDecaysInSQL(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	userID, _ := testdb.User(t, st, "aff@example.com", true)
	d := Dim{"topic", "ai"}
	if err := ApplyDeltas(ctx, st.Pool, userID, map[Dim]float64{d: 2}); err != nil {
		t.Fatal(err)
	}
	// Age the weight by one half-life; the next delta applies on top of the decayed value.
	if _, err := st.Pool.Exec(ctx, `UPDATE affinities SET updated_at = now() - interval '30 days' WHERE user_id = $1`, userID); err != nil {
		t.Fatal(err)
	}
	a, err := LoadAffinities(ctx, st.Pool, userID, time.Now())
	if err != nil || a[d] < 0.99 || a[d] > 1.01 {
		t.Fatalf("decayed read %v %v", a[d], err)
	}
	if err := ApplyDeltas(ctx, st.Pool, userID, map[Dim]float64{d: 1}); err != nil {
		t.Fatal(err)
	}
	a, _ = LoadAffinities(ctx, st.Pool, userID, time.Now())
	if a[d] < 1.99 || a[d] > 2.01 {
		t.Fatalf("decay then add = %v", a[d])
	}
	if err := ApplyDeltas(ctx, st.Pool, userID, map[Dim]float64{d: 50}); err != nil {
		t.Fatal(err)
	}
	a, _ = LoadAffinities(ctx, st.Pool, userID, time.Now())
	if a[d] > MaxAffinity+1e-6 {
		t.Fatalf("clamped = %v", a[d])
	}
}

func TestFeedbackUpdatesAffinities(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	userID, _ := testdb.User(t, st, "fb@example.com", true)
	sid := insertStory(t, st, "e9", "Chip export rules tightened", []string{"technology"}, 70, "theverge.com")
	if _, err := st.Pool.Exec(ctx, `UPDATE stories SET entities = '{nvidia}', countries = '{US}' WHERE id = $1`, sid); err != nil {
		t.Fatal(err)
	}
	var itemID int64
	if err := st.Pool.QueryRow(ctx, `INSERT INTO feed_items (user_id, story_id, headline, body) VALUES ($1, $2, 'h', 'b') RETURNING id`, userID, sid).Scan(&itemID); err != nil {
		t.Fatal(err)
	}
	r := &Repo{Pool: st.Pool}
	weight := func(kind, key string) float64 {
		a, _ := LoadAffinities(ctx, st.Pool, userID, time.Now())
		return a[Dim{kind, key}]
	}
	if err := r.React(ctx, userID, itemID, "like", ""); err != nil {
		t.Fatal(err)
	}
	if w := weight("entity", "nvidia"); w < 0.99 || w > 1.01 {
		t.Fatalf("like → %v", w)
	}
	if w := weight("source", "theverge.com"); w < 0.99 {
		t.Fatalf("source like → %v", w)
	}
	// Switching to a topic dislike undoes the like everywhere and penalizes only the topic.
	if err := r.React(ctx, userID, itemID, "dislike", "topic"); err != nil {
		t.Fatal(err)
	}
	if w := weight("entity", "nvidia"); w > 0.01 || w < -0.01 {
		t.Fatalf("entity after switch → %v", w)
	}
	if w := weight("topic", "technology"); w > -1.49 || w < -1.51 {
		t.Fatalf("topic after dislike → %v", w)
	}
	if err := r.React(ctx, userID, itemID, "", ""); err != nil {
		t.Fatal(err)
	}
	if w := weight("topic", "technology"); w > 0.01 || w < -0.01 {
		t.Fatalf("topic after undo → %v", w)
	}
	// Opens learn once; long dwell learns once when it crosses 20 s.
	_ = r.RecordEvents(ctx, userID, []Event{{ItemID: itemID, Kind: "open"}, {ItemID: itemID, Kind: "open"}})
	if w := weight("country", "US"); w < 0.29 || w > 0.31 {
		t.Fatalf("open → %v", w)
	}
	_ = r.RecordEvents(ctx, userID, []Event{{ItemID: itemID, Kind: "dwell", ValueMs: 15000}, {ItemID: itemID, Kind: "dwell", ValueMs: 10000}, {ItemID: itemID, Kind: "dwell", ValueMs: 10000}})
	if w := weight("country", "US"); w < 0.79 || w > 0.81 {
		t.Fatalf("dwell → %v", w)
	}
	if n, _ := ExplicitEventsSince(ctx, st.Pool, userID, nil); n != 2 {
		t.Fatalf("explicit events = %d", n)
	}
	if err := r.React(ctx, userID, 999999, "like", ""); err != store.ErrNotFound {
		t.Fatalf("foreign item: %v", err)
	}
}
