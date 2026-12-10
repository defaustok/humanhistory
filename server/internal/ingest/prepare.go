// Package ingest pulls articles from Event Registry and groups them into stories by event.
package ingest

import (
	"encoding/json"
	"sort"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/newsapi"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// MaxArticleAge drops articles whose publication time is older than this (live news only).
const MaxArticleAge = 72 * time.Hour

// MaxBodyWords is how much of an article body is stored (triage reads the first ~250 words, explain up to ~700).
const MaxBodyWords = 900

// Row is an article ready to be stored.
type Row struct {
	URI         string
	URL         string
	Title       string
	Body        string
	Lang        string
	SourceURI   string
	SourceTitle string
	SourceRank  *int
	// SourceCountry is the outlet's country (English name, "" when unknown); explain diversifies on it.
	SourceCountry string
	PublishedAt   time.Time
	CollectedAt   time.Time
	EventURI      string
	Concepts      json.RawMessage
	Categories    json.RawMessage
}

// PrepStats counts why articles were dropped.
type PrepStats struct {
	In, Kept, Stale, Denied, Invalid, Dup int
}

// Prepare filters and normalizes a batch of articles: drops deny-listed sources, articles published more
// than MaxArticleAge before now, rows without a URI or URL, and in-batch duplicates.
func Prepare(arts []newsapi.Article, now time.Time) ([]Row, PrepStats) {
	st := PrepStats{In: len(arts)}
	seen := map[string]bool{}
	var out []Row
	for _, a := range arts {
		if a.URI == "" || a.URL == "" || strings.TrimSpace(a.Title) == "" {
			st.Invalid++
			continue
		}
		if seen[a.URI] {
			st.Dup++
			continue
		}
		seen[a.URI] = true
		if config.Denied(a.Source.URI) || config.Denied(textutil.Domain(a.URL)) {
			st.Denied++
			continue
		}
		pub := a.PublishedAt()
		if pub.IsZero() || now.Sub(pub) > MaxArticleAge {
			st.Stale++
			continue
		}
		collected := a.CollectedAt()
		if collected.IsZero() {
			collected = now
		}
		var rank *int
		if r := a.Rank(); r > 0 {
			rank = &r
		}
		srcURI := strings.ToLower(a.Source.URI)
		if srcURI == "" {
			srcURI = textutil.Domain(a.URL)
		}
		out = append(out, Row{
			URI: a.URI, URL: a.URL, Title: strings.TrimSpace(a.Title), Body: textutil.TruncateWords(a.Body, MaxBodyWords),
			Lang: a.Lang, SourceURI: srcURI, SourceTitle: sourceTitle(a.Source.Title, srcURI), SourceRank: rank,
			SourceCountry: a.Source.Country(), PublishedAt: pub, CollectedAt: collected, EventURI: a.EventURI,
			Concepts: concepts(a.Concepts), Categories: categories(a.Categories),
		})
	}
	st.Kept = len(out)
	return out, st
}

// sourceTitle cleans Event Registry titles that are just the site URL.
func sourceTitle(title, uri string) string {
	t := strings.TrimSpace(title)
	if t == "" || strings.HasPrefix(t, "http://") || strings.HasPrefix(t, "https://") {
		return uri
	}
	return t
}

type conceptRow struct {
	URI   string `json:"uri"`
	Label string `json:"label"`
	Type  string `json:"type"`
	Score int    `json:"score"`
}

// concepts keeps the 8 highest-scored concepts as [{uri,label,type,score}].
func concepts(cs []newsapi.Concept) json.RawMessage {
	rows := make([]conceptRow, 0, len(cs))
	for _, c := range cs {
		rows = append(rows, conceptRow{URI: c.URI, Label: c.Label.Eng(), Type: c.Type, Score: c.Score})
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].Score > rows[j].Score })
	if len(rows) > 8 {
		rows = rows[:8]
	}
	b, _ := json.Marshal(rows)
	return b
}

func categories(cs []newsapi.Category) json.RawMessage {
	if len(cs) > 5 {
		cs = cs[:5]
	}
	if cs == nil {
		cs = []newsapi.Category{}
	}
	b, _ := json.Marshal(cs)
	return b
}

// GroupByEvent groups rows by Event Registry event URI. Rows without an event stay out (unattached).
func GroupByEvent(rows []Row) map[string][]Row {
	out := map[string][]Row{}
	for _, r := range rows {
		if r.EventURI != "" {
			out[r.EventURI] = append(out[r.EventURI], r)
		}
	}
	return out
}

// StoryStats is what the analysis threshold looks at.
type StoryStats struct {
	ArticleCount         int
	SourceCount          int
	BestRank             int // lowest importanceRank among the story's sources; 0 = unknown
	Analyzed             bool
	AnalyzedArticleCount int
}

// TopSourceRank is the importanceRank at or below which a single source is enough to analyze a story.
const TopSourceRank = 2000

// NeedsAnalysis is the analysis threshold: a new story needs ≥ 2 articles from ≥ 2 sources or one top-ranked source;
// an analyzed story is analyzed again once it has at least doubled.
func NeedsAnalysis(s StoryStats) bool {
	if !s.Analyzed {
		return (s.ArticleCount >= 2 && s.SourceCount >= 2) || (s.BestRank > 0 && s.BestRank <= TopSourceRank)
	}
	return s.ArticleCount >= 2*max(1, s.AnalyzedArticleCount)
}

// MaxLookback is how far back the minute stream can be asked to go.
const MaxLookback = 4 * time.Hour

// Cursor turns the saved stream cursor into the next updatesAfter time: it defaults to one interval ago
// and is clamped into (now-4h, now].
func Cursor(saved string, now time.Time, interval time.Duration) time.Time {
	t, err := time.Parse(time.RFC3339, saved)
	if err != nil || t.IsZero() {
		t = now.Add(-interval)
	}
	if floor := now.Add(-MaxLookback + time.Minute); t.Before(floor) {
		t = floor
	}
	if t.After(now) {
		t = now
	}
	return t.UTC().Truncate(time.Second)
}

// NextCursor picks the cursor after a stream pull. A full page may be truncated, so the cursor only advances to the
// newest collected article; a partial page means everything up to the server time was seen.
func NextCursor(arts []newsapi.Article, limit int, prev, currTime, now time.Time) time.Time {
	newest := prev
	for _, a := range arts {
		if c := a.CollectedAt(); c.After(newest) {
			newest = c
		}
	}
	if len(arts) < limit {
		end := currTime
		if end.IsZero() {
			end = now
		}
		if end.After(newest) {
			newest = end
		}
	}
	if newest.After(now) {
		newest = now
	}
	return newest.UTC()
}
