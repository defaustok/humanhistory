package wiki

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/httpx"
)

// Run with LIVE=1 go test ./internal/sources/wiki -run Live -v
func TestLiveWiki(t *testing.T) {
	if os.Getenv("LIVE") == "" {
		t.Skip("set LIVE=1")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	c := &Client{HTTP: httpx.New("HumanHistoryBot/1.0 (+https://github.com/defaustok/humanhistory)")}
	d := time.Date(2023, 10, 7, 0, 0, 0, 0, time.UTC)
	items, err := c.CurrentEvents(ctx, d)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("items=%d", len(items))
	for _, it := range items[:min(4, len(items))] {
		t.Logf("[%s] topic=%q titles=%v\n   %s", it.Section, it.Topic, it.WikiTitles[:min(3, len(it.WikiTitles))], it.Text)
	}
	rev, err := c.RevisionAsOf(ctx, items[0].WikiTitles[0], d.AddDate(0, 0, 1))
	if err != nil {
		t.Fatal(err)
	}
	paras, err := c.RevisionParagraphs(ctx, rev.RevID)
	if err != nil {
		t.Fatal(err)
	}
	ex := Excerpt(paras, items[0].Text, 2, 400)
	t.Logf("rev %s %d %s paras=%d\n%s", rev.Title, rev.RevID, rev.Timestamp, len(paras), ex)
	pv, err := c.PageviewsTop(ctx, d)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("pageviews top3: %v", pv[:3])
}
