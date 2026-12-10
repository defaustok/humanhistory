package analyze

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/ingest"
	"github.com/defaustok/humanhistory/server/internal/newsapi"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

func TestRunAnalyzesPendingStories(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	b, err := os.ReadFile("../newsapi/testdata/stream.json")
	if err != nil {
		t.Fatal(err)
	}
	var resp struct {
		RecentActivityArticles struct {
			Activity []newsapi.Article `json:"activity"`
		} `json:"recentActivityArticles"`
	}
	if err := json.Unmarshal(b, &resp); err != nil {
		t.Fatal(err)
	}
	// Shift the fixture into the last 48 hours so the stories count as live.
	now := time.Now().UTC()
	rows, _ := ingest.Prepare(resp.RecentActivityArticles.Activity, time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC))
	for i := range rows {
		rows[i].PublishedAt = now.Add(-time.Duration(i+1) * time.Minute)
	}
	if _, err := (&ingest.Ingester{Store: st, Log: log}).Save(ctx, rows); err != nil {
		t.Fatal(err)
	}

	f := &fakeLLM{refuse: 0}
	a := &Analyzer{Pool: st.Pool, LLM: f, Model: "claude-haiku-5-5", Log: log}
	pending, err := a.Pending(ctx, BatchLimit)
	if err != nil {
		t.Fatal(err)
	}
	if len(pending) != 3 {
		t.Fatalf("pending = %d", len(pending))
	}
	for _, p := range pending {
		if len(p.Articles) == 0 || len(p.Articles) > ArticlesPerStory {
			t.Fatalf("story %d has %d articles", p.ID, len(p.Articles))
		}
	}
	res, err := a.Run(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if res.Analyzed != 3 || res.Calls != 1 {
		t.Fatalf("run %+v", res)
	}
	var analyzed int
	_ = st.Pool.QueryRow(ctx, `SELECT count(*) FROM stories WHERE analysis->>'title' <> '' AND topics = '{world}' AND analyzed_article_count = article_count`).Scan(&analyzed)
	if analyzed != 3 {
		t.Fatalf("analyzed rows = %d", analyzed)
	}
	if again, _ := a.Pending(ctx, BatchLimit); len(again) != 0 {
		t.Fatalf("still pending: %d", len(again))
	}
	// Doubling a story makes it pending again, with the previous analysis attached.
	if _, err := st.Pool.Exec(ctx, `UPDATE stories SET article_count = article_count * 2 WHERE event_uri = 'eng-12258726'`); err != nil {
		t.Fatal(err)
	}
	again, _ := a.Pending(ctx, BatchLimit)
	if len(again) != 1 || again[0].Prev == nil || again[0].Prev.Title == "" {
		t.Fatalf("re-analysis pending: %+v", again)
	}
	res, err = a.Run(ctx)
	if err != nil || len(res.Reanalyzed) != 1 || res.Reanalyzed[0] != again[0].ID {
		t.Fatalf("re-analysis run %+v %v", res, err)
	}
}
