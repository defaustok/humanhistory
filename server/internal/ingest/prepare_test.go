package ingest

import (
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/newsapi"
)

var fixtureNow = time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)

func streamFixture(t *testing.T) []newsapi.Article {
	t.Helper()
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
	return resp.RecentActivityArticles.Activity
}

func TestPrepareFiltersDeniedStaleAndDuplicates(t *testing.T) {
	arts := streamFixture(t)
	arts = append(arts, arts[0]) // in-batch duplicate
	rows, st := Prepare(arts, fixtureNow)
	if st.Denied != 1 { // nytimes.com
		t.Errorf("denied = %d", st.Denied)
	}
	if st.Stale != 1 { // newagebd.net, published 2026-07-06
		t.Errorf("stale = %d", st.Stale)
	}
	if st.Dup != 1 {
		t.Errorf("dup = %d", st.Dup)
	}
	if len(rows) != 14 || st.Kept != 14 {
		t.Fatalf("kept %d rows", len(rows))
	}
	for _, r := range rows {
		if r.SourceURI == "nytimes.com" || r.SourceURI == "newagebd.net" {
			t.Fatalf("should have been dropped: %s", r.SourceURI)
		}
		if r.SourceTitle == "" || r.PublishedAt.IsZero() || r.CollectedAt.IsZero() {
			t.Fatalf("incomplete row %+v", r)
		}
	}
}

func TestSourceCountry(t *testing.T) {
	city := &newsapi.Location{Type: "place", Label: newsapi.Label{"eng": "Jakarta"},
		Country: &newsapi.Location{Type: "country", Label: newsapi.Label{"eng": "Indonesia"}}}
	for _, c := range []struct {
		loc  *newsapi.Location
		want string
	}{{nil, ""}, {city, "Indonesia"}, {&newsapi.Location{Type: "country", Label: newsapi.Label{"eng": "Ukraine"}}, "Ukraine"},
		{&newsapi.Location{Type: "place", Label: newsapi.Label{"eng": "Nowhere"}}, ""}} {
		if got := (newsapi.Source{Location: c.loc}).Country(); got != c.want {
			t.Errorf("country %v = %q, want %q", c.loc, got, c.want)
		}
	}
}

func TestPrepareDropsSubdomainsOfDeniedSources(t *testing.T) {
	a := newsapi.Article{URI: "1", URL: "https://uk.reuters.com/x", Title: "t", DateTimePub: "2026-12-09T20:00:00Z",
		Source: newsapi.Source{URI: "uk.reuters.com"}}
	if rows, st := Prepare([]newsapi.Article{a}, fixtureNow); len(rows) != 0 || st.Denied != 1 {
		t.Fatalf("rows %d stats %+v", len(rows), st)
	}
}

func TestGroupByEvent(t *testing.T) {
	rows, _ := Prepare(streamFixture(t), fixtureNow)
	g := GroupByEvent(rows)
	if len(g) != 3 {
		t.Fatalf("groups = %d", len(g))
	}
	if n := len(g["eng-12258726"]); n != 9 {
		t.Errorf("papua group = %d", n)
	}
	if n := len(g["eng-12258800"]); n != 2 {
		t.Errorf("geminids group = %d", n)
	}
	if _, ok := g[""]; ok {
		t.Error("articles without an event must stay unattached")
	}
}

func TestNeedsAnalysis(t *testing.T) {
	cases := []struct {
		name string
		s    StoryStats
		want bool
	}{
		{"single article, unknown rank", StoryStats{ArticleCount: 1, SourceCount: 1}, false},
		{"two articles one source", StoryStats{ArticleCount: 2, SourceCount: 1, BestRank: 50000}, false},
		{"two articles two sources", StoryStats{ArticleCount: 2, SourceCount: 2}, true},
		{"top-ranked source alone", StoryStats{ArticleCount: 1, SourceCount: 1, BestRank: 270}, true},
		{"rank just above threshold", StoryStats{ArticleCount: 1, SourceCount: 1, BestRank: 2001}, false},
		{"analyzed, not doubled", StoryStats{ArticleCount: 7, SourceCount: 5, Analyzed: true, AnalyzedArticleCount: 4}, false},
		{"analyzed, doubled", StoryStats{ArticleCount: 8, SourceCount: 5, Analyzed: true, AnalyzedArticleCount: 4}, true},
		{"analyzed with zero count", StoryStats{ArticleCount: 2, Analyzed: true}, true},
	}
	for _, c := range cases {
		if got := NeedsAnalysis(c.s); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
}

func TestCursor(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	if got := Cursor("", now, 15*time.Minute); !got.Equal(now.Add(-15 * time.Minute)) {
		t.Errorf("default = %v", got)
	}
	if got := Cursor("2026-12-10T11:50:00Z", now, 15*time.Minute); !got.Equal(now.Add(-10 * time.Minute)) {
		t.Errorf("saved = %v", got)
	}
	if got := Cursor("2026-12-09T01:00:00Z", now, 15*time.Minute); !got.Equal(now.Add(-MaxLookback + time.Minute)) {
		t.Errorf("clamped = %v", got)
	}
	if got := Cursor("2026-12-11T00:00:00Z", now, 15*time.Minute); !got.Equal(now) {
		t.Errorf("future = %v", got)
	}
}

func TestNextCursor(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	prev := now.Add(-15 * time.Minute)
	arts := []newsapi.Article{{DateTime: "2026-12-10T11:50:00Z"}, {DateTime: "2026-12-10T11:55:00Z"}}
	// Full page: advance only to the newest collected article.
	if got := NextCursor(arts, 2, prev, now, now); !got.Equal(now.Add(-5 * time.Minute)) {
		t.Errorf("full page = %v", got)
	}
	// Partial page: everything up to the server time was seen.
	curr := now.Add(-time.Minute)
	if got := NextCursor(arts, 100, prev, curr, now); !got.Equal(curr) {
		t.Errorf("partial page = %v", got)
	}
	if got := NextCursor(nil, 100, prev, time.Time{}, now); !got.Equal(now) {
		t.Errorf("empty = %v", got)
	}
}

func TestTargetedQueriesDedupAndLimit(t *testing.T) {
	sets := [][]string{{"Formula 1", "Grand Prix"}, {"Formula 1", "Grand Prix"}, {" ", ""}, {"Max Verstappen"}}
	qs := TargetedQueries(sets, []string{"UA", "UA", "XX", "DE"}, fixtureNow, 10)
	if len(qs) != 4 {
		t.Fatalf("queries = %d: %+v", len(qs), qs)
	}
	if qs[0].Kind != "keywords" || len(qs[0].Query.Keywords) != 2 || qs[0].Query.SortBy != "date" {
		t.Errorf("first = %+v", qs[0])
	}
	if !qs[0].Query.DateStart.Equal(fixtureNow.Add(-24 * time.Hour)) {
		t.Errorf("dateStart = %v", qs[0].Query.DateStart)
	}
	if qs[2].Kind != "country" || qs[2].Query.SourceLocationURIs[0] != "http://en.wikipedia.org/wiki/Ukraine" {
		t.Errorf("country = %+v", qs[2])
	}
	if len(qs[0].Query.IgnoreSourceURIs) == 0 {
		t.Error("deny-list missing")
	}
	if got := TargetedQueries(sets, []string{"UA", "DE"}, fixtureNow, 2); len(got) != 2 {
		t.Errorf("limit: %d", len(got))
	}
}
