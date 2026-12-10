package ingest

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/newsapi"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

type fakeNews struct {
	stream newsapi.StreamResult
	usage  newsapi.Usage
	calls  int
	last   newsapi.StreamQuery
}

func (f *fakeNews) MinuteStream(_ context.Context, q newsapi.StreamQuery) (newsapi.StreamResult, error) {
	f.calls++
	f.last = q
	return f.stream, nil
}

func (f *fakeNews) Search(context.Context, newsapi.SearchQuery) (newsapi.SearchResult, error) {
	f.calls++
	return newsapi.SearchResult{}, nil
}

func (f *fakeNews) Usage(context.Context) (newsapi.Usage, error) { return f.usage, nil }

func TestTickSavesStoriesAndAdvancesCursor(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	news := &fakeNews{stream: newsapi.StreamResult{Articles: streamFixture(t), CurrTime: fixtureNow.Add(-time.Minute)}}
	in := &Ingester{
		Store: st, News: news, Profiles: &profile.Repo{Pool: st.Pool}, Notify: &notify.Notifier{Log: log}, Log: log,
		MaxArticles: 100, Interval: 15 * time.Minute, TokenReserve: 300, Now: func() time.Time { return fixtureNow },
	}
	res, err := in.Tick(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if res.Saved != 14 || res.Stories != 3 || res.NeedAnalysis != 3 {
		t.Fatalf("result %+v", res)
	}
	if news.last.Langs[0] != "eng" || !news.last.SkipArticlesWithoutEvent || news.last.EndSourceRankPercentile != 30 ||
		!news.last.UpdatesAfter.Equal(fixtureNow.Add(-15*time.Minute)) {
		t.Fatalf("query %+v", news.last)
	}
	if got := st.GetSetting(ctx, keyCursor, ""); got != "2026-12-09T23:59:00Z" {
		t.Fatalf("cursor %s", got)
	}

	var n, src int
	var langs []string
	var lastSeen time.Time
	if err := st.Pool.QueryRow(ctx, `SELECT article_count, source_count, langs, last_seen FROM stories WHERE event_uri = 'eng-12258726'`).
		Scan(&n, &src, &langs, &lastSeen); err != nil {
		t.Fatal(err)
	}
	if n != 9 || src != 9 || len(langs) == 0 || lastSeen.After(fixtureNow) {
		t.Fatalf("papua story: n=%d src=%d langs=%v last=%v", n, src, langs, lastSeen)
	}
	var unattached int
	_ = st.Pool.QueryRow(ctx, `SELECT count(*) FROM articles WHERE story_id IS NULL`).Scan(&unattached)
	if unattached != 1 {
		t.Fatalf("unattached = %d", unattached)
	}

	// Re-ingesting the same articles is idempotent.
	if _, err := in.Tick(ctx); err != nil {
		t.Fatal(err)
	}
	_ = st.Pool.QueryRow(ctx, `SELECT article_count FROM stories WHERE event_uri = 'eng-12258726'`).Scan(&n)
	if n != 9 {
		t.Fatalf("after re-ingest n=%d", n)
	}

	// Token guard: below the reserve, ingestion pauses without calling Event Registry.
	news.usage = newsapi.Usage{AvailableTokens: 2000, UsedTokens: 1800}
	if _, err := in.CheckUsage(ctx, nil); err != nil {
		t.Fatal(err)
	}
	if !in.Paused(ctx) {
		t.Fatal("should be paused")
	}
	calls := news.calls
	if _, err := in.Tick(ctx); err != nil || news.calls != calls {
		t.Fatalf("paused tick called the API (err %v)", err)
	}
	if st.GetSetting(ctx, keyAlertDay, "") != fixtureNow.Format("2006-01-02") {
		t.Fatal("alert day not recorded")
	}
}

func TestPrune(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	in := &Ingester{Store: st, Log: log, Now: func() time.Time { return fixtureNow }}
	rows, _ := Prepare(streamFixture(t), fixtureNow)
	if _, err := in.Save(ctx, rows); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Pool.Exec(ctx, `UPDATE articles SET collected_at = now() - interval '20 days'`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Pool.Exec(ctx, `UPDATE stories SET last_seen = now() - interval '40 days'`); err != nil {
		t.Fatal(err)
	}
	res, err := in.Prune(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if res.BodiesCleared != 14 || res.StoriesDeleted != 3 || res.ArticlesDeleted != 14 {
		t.Fatalf("prune %+v", res)
	}
}
