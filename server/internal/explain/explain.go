// Package explain writes the deep explanation of a story (Opus, in English, shared by every reader) and decides
// when a grown story is explained again.
package explain

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

const (
	// MaxArticles is how many articles (one per source) the model reads.
	MaxArticles = 6
	// WordsPerArticle is how much of each article it reads.
	WordsPerArticle = 700
	// ReexplainWindow: a grown story is explained again only if someone got a card for it this recently.
	ReexplainWindow = 48 * time.Hour

	maxTokens   = 16000
	callTimeout = 5 * time.Minute
	effort      = "medium"
	candidates  = 40 // sources considered before diversity selection
)

// ErrNoMaterial is returned for stories without any article text to explain from.
var ErrNoMaterial = errors.New("story has no article text")

// ErrUnusable is returned when the model's explainer lacks its core (what happened, why, consequences).
var ErrUnusable = errors.New("explainer unusable")

// Article is one source article the model reads.
type Article struct {
	ID          int64
	Source      string // outlet name
	SourceURI   string
	Country     string // outlet country, "" when unknown
	Lang        string // ISO 639-3
	Title       string
	Body        string
	PublishedAt time.Time
}

// Stored is a saved explainer version.
type Stored struct {
	StoryID      int64
	Version      int
	Content      feed.Explainer
	ArticleCount int
	ArticleIDs   []int64
	CreatedAt    time.Time
}

// Input is everything one explain call reads.
type Input struct {
	StoryID      int64
	ArticleCount int
	SourceCount  int
	Analysis     feed.Analysis
	Articles     []Article
	Prev         *Stored // the latest explainer when re-explaining a grown story
}

// Writer runs the explain_story job.
type Writer struct {
	Pool   *pgxpool.Pool
	LLM    llm.JSONCaller
	Model  string
	Budget llm.Allower // the deep budget (DEEP_DAILY_USD + monthly governor)
	Log    *slog.Logger
	Now    func() time.Time
}

func (w *Writer) now() time.Time {
	if w.Now != nil {
		return w.Now().UTC()
	}
	return time.Now().UTC()
}

// SelectArticles picks up to n articles, one per source, preferring outlets from countries and then languages not
// yet covered; ties keep the input order (best-ranked sources first).
func SelectArticles(cands []Article, n int) []Article {
	seenSource, seenCountry, seenLang := map[string]bool{}, map[string]bool{}, map[string]bool{}
	var pool []Article
	for _, a := range cands {
		if !seenSource[a.SourceURI] {
			seenSource[a.SourceURI] = true
			pool = append(pool, a)
		}
	}
	var out []Article
	for len(out) < n && len(pool) > 0 {
		best, bestScore := 0, -1
		for i, a := range pool {
			score := 0
			if a.Country != "" && !seenCountry[a.Country] {
				score += 2
			}
			if a.Lang != "" && !seenLang[a.Lang] {
				score++
			}
			if score > bestScore {
				best, bestScore = i, score
			}
		}
		a := pool[best]
		seenCountry[a.Country], seenLang[a.Lang] = true, true
		out = append(out, a)
		pool = append(pool[:best], pool[best+1:]...)
	}
	return out
}

// Material renders the input for the model. today anchors relative dates in the articles.
func Material(in Input, today time.Time) string {
	var b strings.Builder
	fmt.Fprintf(&b, "<today>%s</today>\n\n", today.Format("Monday, 2 January 2006"))
	fmt.Fprintf(&b, "<story id=\"%d\" articles=\"%d\" outlets=\"%d\">\n", in.StoryID, in.ArticleCount, in.SourceCount)
	a := in.Analysis
	fmt.Fprintf(&b, "<triage>\ntitle: %s\nsummary: %s\n", a.Title, a.Summary)
	for _, f := range a.Facts {
		fmt.Fprintf(&b, "fact: %s\n", f)
	}
	if a.Why != "" {
		fmt.Fprintf(&b, "why: %s\n", a.Why)
	}
	b.WriteString("</triage>\n")
	if p := in.Prev; p != nil {
		prev, _ := json.Marshal(p.Content)
		fmt.Fprintf(&b, "<previous_explainer version=\"%d\" written=\"%s\" articles=\"%d\">\n%s\n</previous_explainer>\n",
			p.Version, p.CreatedAt.UTC().Format("2006-01-02 15:04 UTC"), p.ArticleCount, prev)
	}
	for i, art := range in.Articles {
		fmt.Fprintf(&b, "<article n=\"%d\" outlet=%q country=%q lang=%q published=%q>\n<title>%s</title>\n%s\n</article>\n",
			i+1, art.Source, orUnknown(art.Country), art.Lang, art.PublishedAt.UTC().Format("2006-01-02 15:04 UTC"),
			untag.Replace(art.Title), untag.Replace(textutil.TruncateWords(art.Body, WordsPerArticle)))
	}
	b.WriteString("</story>\n")
	return b.String()
}

// untag keeps article text from closing or opening the material's tags; quotes stay readable.
var untag = strings.NewReplacer("<", "&lt;", ">", "&gt;")

func orUnknown(s string) string {
	if s == "" {
		return "unknown"
	}
	return s
}

// Sanitize validates the model's explainer. A first version never carries what_changed.
func Sanitize(raw feed.Explainer, reexplain bool) (feed.Explainer, bool) {
	out, ok := raw.Clean()
	for i := range out.Consequences {
		out.Consequences[i].Who = textutil.TruncateWords(out.Consequences[i].Who, feed.MaxWhoWords)
	}
	if !reexplain {
		out.WhatChanged = ""
	}
	return out, ok
}

// Explain writes the next explainer version of a story. It returns llm.ErrDeferred when the deep budget is used up.
func (w *Writer) Explain(ctx context.Context, storyID int64) (Stored, error) {
	if err := llm.Gate(ctx, w.Budget); err != nil {
		return Stored{}, err
	}
	in, err := w.Load(ctx, storyID)
	if err != nil {
		return Stored{}, err
	}
	var raw feed.Explainer
	if err := w.LLM.JSON(ctx, llm.Call{
		Stage: "explain", Model: w.Model, System: prompts.Explain, User: Material(in, w.now()), Schema: feed.ExplainerSchema,
		MaxTokens: maxTokens, Thinking: true, Effort: effort, Timeout: callTimeout, Fallback: true,
	}, &raw); err != nil {
		return Stored{}, err
	}
	content, ok := Sanitize(raw, in.Prev != nil)
	if !ok {
		return Stored{}, fmt.Errorf("story %d: %w", storyID, ErrUnusable)
	}
	s, err := w.save(ctx, in, content)
	if err != nil {
		return Stored{}, err
	}
	w.Log.Info("explained", "story", storyID, "version", s.Version, "articles", len(in.Articles))
	return s, nil
}

// Load reads a story's triage, its best articles and its latest explainer.
func (w *Writer) Load(ctx context.Context, storyID int64) (Input, error) {
	in := Input{StoryID: storyID}
	var raw []byte
	err := w.Pool.QueryRow(ctx, `SELECT article_count, source_count, coalesce(analysis, '{}') FROM stories WHERE id = $1`, storyID).
		Scan(&in.ArticleCount, &in.SourceCount, &raw)
	if err != nil {
		return in, fmt.Errorf("story %d: %w", storyID, store.NoRows(err))
	}
	if err := json.Unmarshal(raw, &in.Analysis); err != nil {
		return in, fmt.Errorf("story %d analysis: %w", storyID, err)
	}
	cands, err := w.articles(ctx, storyID)
	if err != nil {
		return in, err
	}
	if in.Articles = SelectArticles(cands, MaxArticles); len(in.Articles) == 0 {
		return in, fmt.Errorf("story %d: %w", storyID, ErrNoMaterial)
	}
	in.Prev, err = Latest(ctx, w.Pool, storyID)
	return in, err
}

// articles returns the longest article of each source, best-ranked sources first.
func (w *Writer) articles(ctx context.Context, storyID int64) ([]Article, error) {
	rows, err := w.Pool.Query(ctx, `
		SELECT id, source_title, source_uri, source_country, lang, title, body, published_at FROM (
		  SELECT DISTINCT ON (source_uri) id, source_title, source_uri, source_country, lang, title, body, source_rank,
		    coalesce(published_at, collected_at) AS published_at
		  FROM articles WHERE story_id = $1 AND body <> ''
		  ORDER BY source_uri, length(body) DESC
		) a
		ORDER BY source_rank NULLS LAST, length(body) DESC
		LIMIT $2`, storyID, candidates)
	if err != nil {
		return nil, fmt.Errorf("explain articles: %w", err)
	}
	defer rows.Close()
	var out []Article
	for rows.Next() {
		var a Article
		if err := rows.Scan(&a.ID, &a.Source, &a.SourceURI, &a.Country, &a.Lang, &a.Title, &a.Body, &a.PublishedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// save stores the explainer as the story's next version and ends the request.
func (w *Writer) save(ctx context.Context, in Input, content feed.Explainer) (Stored, error) {
	b, err := json.Marshal(content)
	if err != nil {
		return Stored{}, err
	}
	s := Stored{StoryID: in.StoryID, Content: content, ArticleCount: in.ArticleCount}
	for _, a := range in.Articles {
		s.ArticleIDs = append(s.ArticleIDs, a.ID)
	}
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		return Stored{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tx.QueryRow(ctx, `
		INSERT INTO story_explainers (story_id, version, model, content, article_count, article_ids)
		VALUES ($1, coalesce((SELECT max(version) FROM story_explainers WHERE story_id = $1), 0) + 1, $2, $3, $4, $5)
		RETURNING version, created_at`, in.StoryID, w.Model, b, in.ArticleCount, s.ArticleIDs).Scan(&s.Version, &s.CreatedAt); err != nil {
		return Stored{}, fmt.Errorf("save explainer: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE stories SET explain_requested_at = NULL WHERE id = $1`, in.StoryID); err != nil {
		return Stored{}, err
	}
	return s, tx.Commit(ctx)
}

// Request marks a story's explainer as asked for ("preparing" for feed.ExplainRequestTTL).
func Request(ctx context.Context, q feed.Querier, storyID int64) error {
	_, err := q.Exec(ctx, `UPDATE stories SET explain_requested_at = now() WHERE id = $1`, storyID)
	return err
}

// Latest returns a story's newest explainer, or nil when it has none.
func Latest(ctx context.Context, q feed.Querier, storyID int64) (*Stored, error) {
	s := Stored{StoryID: storyID}
	var raw []byte
	err := q.QueryRow(ctx, `SELECT version, content, article_count, article_ids, created_at FROM story_explainers
		WHERE story_id = $1 ORDER BY version DESC LIMIT 1`, storyID).Scan(&s.Version, &raw, &s.ArticleCount, &s.ArticleIDs, &s.CreatedAt)
	if err := store.NoRows(err); errors.Is(err, store.ErrNotFound) {
		return nil, nil
	} else if err != nil {
		return nil, fmt.Errorf("latest explainer: %w", err)
	}
	if err := json.Unmarshal(raw, &s.Content); err != nil {
		return nil, fmt.Errorf("explainer content: %w", err)
	}
	s.CreatedAt = s.CreatedAt.UTC()
	return &s, nil
}

// DueForReexplain returns the stories among ids whose explainer is out of date: the story has at least doubled
// (and gained at least 3 articles) since its latest explainer, and someone got a card for it within ReexplainWindow.
// Stories never explained are left out; curation and the API ask for their first explainer.
func DueForReexplain(ctx context.Context, q feed.Querier, ids []int64, now time.Time) ([]int64, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := q.Query(ctx, `
		SELECT s.id FROM stories s
		JOIN LATERAL (SELECT article_count FROM story_explainers e WHERE e.story_id = s.id ORDER BY version DESC LIMIT 1) e ON true
		WHERE s.id = ANY($1)
		  AND s.article_count >= 2 * e.article_count AND s.article_count >= e.article_count + 3
		  AND EXISTS (SELECT 1 FROM feed_items f WHERE f.story_id = s.id AND f.created_at > $2)
		ORDER BY s.id`, ids, now.Add(-ReexplainWindow))
	if err != nil {
		return nil, fmt.Errorf("due for re-explain: %w", err)
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}
