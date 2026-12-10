package explain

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

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

// fakeLLM answers every explain call with a fixed explainer and remembers the last call.
type fakeLLM struct {
	calls int
	last  llm.Call
}

func (f *fakeLLM) JSON(_ context.Context, call llm.Call, out any) error {
	f.calls++
	f.last = call
	b, _ := json.Marshal(feed.Explainer{
		WhatHappened: "It happened.", WhyItMatters: "It matters.", WhatChanged: "More reports.",
		Consequences: []feed.Consequence{{Text: "Next step", Horizon: "weeks", Likelihood: "likely", Who: "everyone"}},
	})
	return json.Unmarshal(b, out)
}

type budget bool

func (b budget) Allow(context.Context) (bool, error) { return bool(b), nil }

// seedStory inserts an analyzed story with one article per source; the last source has no body.
func seedStory(t *testing.T, st *store.Store, articles int) int64 {
	t.Helper()
	ctx := context.Background()
	an, _ := json.Marshal(feed.Analysis{Title: "Vote", Summary: "A vote.", Facts: []string{"61-59"}, Kind: "news"})
	var id int64
	if err := st.Pool.QueryRow(ctx, `INSERT INTO stories (event_uri, article_count, source_count, analysis, analyzed_at, explain_requested_at)
		VALUES ($1, $2, $2, $3, now(), now()) RETURNING id`, fmt.Sprintf("ev-%d", time.Now().UnixNano()), articles, an).Scan(&id); err != nil {
		t.Fatal(err)
	}
	countries := []string{"Israel", "United States", "Germany", "Qatar", "France", "Russia", "Turkey", "Japan"}
	for i := range articles {
		body := strings.Repeat("text ", 50)
		if i == articles-1 {
			body = ""
		}
		if _, err := st.Pool.Exec(ctx, `INSERT INTO articles (uri, url, title, body, lang, source_uri, source_title, source_country, source_rank, published_at, story_id)
			VALUES ($1, $2, 'title', $3, 'eng', $4, $4, $5, $6, now(), $7)`, fmt.Sprintf("a-%d-%d", id, i), fmt.Sprintf("https://s%d.com/a", i),
			body, fmt.Sprintf("s%d.com", i), countries[i%len(countries)], 100+i, id); err != nil {
			t.Fatal(err)
		}
	}
	return id
}

func TestExplainSavesVersionsAndRespectsTheBudget(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	id := seedStory(t, st, 8)
	f := &fakeLLM{}
	w := &Writer{Pool: st.Pool, LLM: f, Model: "claude-opus-5-5", Budget: budget(false), Log: slog.New(slog.NewTextHandler(io.Discard, nil))}

	if _, err := w.Explain(ctx, id); !errors.Is(err, llm.ErrDeferred) || f.calls != 0 {
		t.Fatalf("over budget: err %v, calls %d", err, f.calls)
	}

	w.Budget = budget(true)
	s, err := w.Explain(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	c := f.last
	if c.Stage != "explain" || !c.Thinking || c.Effort != "medium" || !c.Fallback || c.Timeout != 5*time.Minute || c.MaxTokens != 16000 {
		t.Fatalf("deep call settings %+v", c)
	}
	if s.Version != 1 || len(s.ArticleIDs) != MaxArticles || s.Content.WhatChanged != "" || s.ArticleCount != 8 {
		t.Fatalf("first explainer %+v", s)
	}
	var requested *time.Time
	var sources int
	if err := st.Pool.QueryRow(ctx, `SELECT s.explain_requested_at, (SELECT count(DISTINCT a.source_uri) FROM articles a
		WHERE a.id = ANY(e.article_ids)) FROM stories s JOIN story_explainers e ON e.story_id = s.id WHERE s.id = $1`, id).
		Scan(&requested, &sources); err != nil {
		t.Fatal(err)
	}
	if requested != nil || sources != MaxArticles {
		t.Fatalf("requested_at %v, distinct sources %d", requested, sources)
	}

	// The second version reads the first and keeps what_changed.
	s2, err := w.Explain(ctx, id)
	if err != nil || s2.Version != 2 || s2.Content.WhatChanged != "More reports." || !strings.Contains(f.last.User, `<previous_explainer version="1"`) {
		t.Fatalf("second explainer %+v %v", s2, err)
	}
	latest, err := Latest(ctx, st.Pool, id)
	if err != nil || latest.Version != 2 {
		t.Fatalf("latest %+v %v", latest, err)
	}
	if none, err := Latest(ctx, st.Pool, id+1000); none != nil || err != nil {
		t.Fatalf("no explainer: %v %v", none, err)
	}
	if _, err := w.Explain(ctx, id+1000); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("missing story: %v", err)
	}
	empty := seedStory(t, st, 1) // its only article has no body
	if _, err := w.Explain(ctx, empty); !errors.Is(err, ErrNoMaterial) {
		t.Fatalf("no material: %v", err)
	}
}

func TestDueForReexplain(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	userID, _ := testdb.User(t, st, "re@example.com", true)
	now := time.Now()
	story := func(explainedAt, nowCount int, cardAge time.Duration) int64 {
		var id int64
		if err := st.Pool.QueryRow(ctx, `INSERT INTO stories (event_uri, article_count) VALUES ($1, $2) RETURNING id`,
			fmt.Sprintf("re-%d", time.Now().UnixNano()), nowCount).Scan(&id); err != nil {
			t.Fatal(err)
		}
		if explainedAt > 0 {
			if _, err := st.Pool.Exec(ctx, `INSERT INTO story_explainers (story_id, version, content, article_count) VALUES ($1, 1, '{}', $2)`,
				id, explainedAt); err != nil {
				t.Fatal(err)
			}
		}
		if cardAge > 0 {
			if _, err := st.Pool.Exec(ctx, `INSERT INTO feed_items (user_id, story_id, headline, body, created_at) VALUES ($1, $2, 'h', 'b', $3)`,
				userID, id, now.Add(-cardAge)); err != nil {
				t.Fatal(err)
			}
		}
		return id
	}
	due := story(3, 6, time.Hour)      // doubled and +3, shown an hour ago
	small := story(2, 4, time.Hour)    // doubled but only +2
	slow := story(4, 7, time.Hour)     // +3 but not doubled
	unseen := story(3, 6, 0)           // nobody has a card
	stale := story(3, 6, 72*time.Hour) // the only card is older than 48 h
	fresh := story(0, 10, time.Hour)   // never explained: not a re-explain
	got, err := DueForReexplain(ctx, st.Pool, []int64{due, small, slow, unseen, stale, fresh}, now)
	if err != nil || len(got) != 1 || got[0] != due {
		t.Fatalf("due %v (want [%d]) %v", got, due, err)
	}
	if got, _ := DueForReexplain(ctx, st.Pool, nil, now); got != nil {
		t.Fatal("no ids, nothing due")
	}
}
