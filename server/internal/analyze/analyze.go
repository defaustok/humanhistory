// Package analyze runs the shared story analysis: Haiku reads each story's articles once and writes a neutral
// English summary, facts, topics, entities, countries and a significance score into stories.
package analyze

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

const (
	// BatchLimit is how many pending stories one run picks up.
	BatchLimit = 40
	// ChunkSize is how many stories go into one model call.
	ChunkSize = 8
	// ArticlesPerStory is how many articles of a story the model reads.
	ArticlesPerStory = 3
	// WordsPerArticle is how much of each article body the model reads.
	WordsPerArticle = 250
)

// Kinds are the allowed story kinds.
var Kinds = []string{"news", "update", "analysis", "feature"}

// Allower is the monthly budget check.
type Allower interface {
	Allow(ctx context.Context) (bool, error)
}

// Analyzer runs the analyze_stories job.
type Analyzer struct {
	Pool  *pgxpool.Pool
	LLM   llm.JSONCaller
	Model string
	Gov   Allower
	Log   *slog.Logger
}

// ArticleText is the part of an article the model reads.
type ArticleText struct {
	Source string
	Lang   string
	Title  string
	Body   string
}

// Input is one pending story.
type Input struct {
	ID           int64
	ArticleCount int
	Articles     []ArticleText
	Prev         *feed.Analysis // previous analysis when re-analyzing a grown story
}

// Output is the sanitized analysis of one story.
type Output struct {
	StoryID      int64
	Analysis     feed.Analysis
	Topics       []string
	Entities     []string
	Countries    []string
	Significance int
}

// Result summarizes a run.
type Result struct {
	Pending, Analyzed, Skipped, Calls int
	Reanalyzed                        []int64 // grown stories analyzed again: candidates for a re-explain
}

// Schema is the structured-output schema of one analysis call.
var Schema = func() map[string]any {
	topicKeys := make([]string, 0, len(feed.Topics))
	for _, t := range feed.Topics {
		topicKeys = append(topicKeys, t.Key)
	}
	str := map[string]any{"type": "string"}
	strs := map[string]any{"type": "array", "items": str}
	return map[string]any{
		"type": "object", "additionalProperties": false, "required": []string{"stories"},
		"properties": map[string]any{
			"stories": map[string]any{
				"type": "array",
				"items": map[string]any{
					"type": "object", "additionalProperties": false,
					"required": []string{"story_id", "title", "summary", "facts", "new_facts", "why", "next", "kind", "topics", "entities", "countries", "significance"},
					"properties": map[string]any{
						"story_id":     map[string]any{"type": "integer"},
						"title":        str,
						"summary":      str,
						"facts":        strs,
						"new_facts":    strs,
						"why":          str,
						"next":         feed.NextSchema,
						"kind":         map[string]any{"type": "string", "enum": Kinds},
						"topics":       map[string]any{"type": "array", "items": map[string]any{"type": "string", "enum": topicKeys}},
						"entities":     strs,
						"countries":    strs,
						"significance": map[string]any{"type": "integer"},
					},
				},
			},
		},
	}
}()

// SystemPrompt is the analysis prompt with the topic catalog appended.
func SystemPrompt() string {
	var b strings.Builder
	b.WriteString(prompts.Analyze)
	for _, t := range feed.Topics {
		fmt.Fprintf(&b, "- %s: %s\n", t.Key, t.Hint)
	}
	return b.String()
}

// Material renders a chunk of stories for the model.
func Material(chunk []Input) string {
	var b strings.Builder
	for _, in := range chunk {
		fmt.Fprintf(&b, "<story id=\"%d\" articles=\"%d\">\n", in.ID, in.ArticleCount)
		if in.Prev != nil {
			fmt.Fprintf(&b, "<previous>\nsummary: %s\n", in.Prev.Summary)
			for _, f := range in.Prev.Facts {
				fmt.Fprintf(&b, "fact: %s\n", f)
			}
			b.WriteString("</previous>\n")
		}
		for _, a := range in.Articles {
			fmt.Fprintf(&b, "<article source=%q lang=%q>\n<title>%s</title>\n%s\n</article>\n",
				a.Source, a.Lang, html.EscapeString(a.Title), textutil.TruncateWords(a.Body, WordsPerArticle))
		}
		b.WriteString("</story>\n\n")
	}
	return b.String()
}

// Chunks splits stories into request-sized groups.
func Chunks(in []Input, size int) [][]Input {
	var out [][]Input
	for i := 0; i < len(in); i += size {
		out = append(out, in[i:min(i+size, len(in))])
	}
	return out
}

type rawStory struct {
	StoryID      int64       `json:"story_id"`
	Title        string      `json:"title"`
	Summary      string      `json:"summary"`
	Facts        []string    `json:"facts"`
	NewFacts     []string    `json:"new_facts"`
	Why          string      `json:"why"`
	Next         []feed.Next `json:"next"`
	Kind         string      `json:"kind"`
	Topics       []string    `json:"topics"`
	Entities     []string    `json:"entities"`
	Countries    []string    `json:"countries"`
	Significance int         `json:"significance"`
}

type rawResponse struct {
	Stories []rawStory `json:"stories"`
}

var alpha2 = regexp.MustCompile(`^[A-Z]{2}$`)

// Sanitize validates and clamps one model answer. ok is false when it is unusable (no title or summary).
func Sanitize(r rawStory) (Output, bool) {
	title, summary := strings.TrimSpace(r.Title), strings.TrimSpace(r.Summary)
	if title == "" || summary == "" {
		return Output{}, false
	}
	kind := r.Kind
	if !slices.Contains(Kinds, kind) {
		kind = "news"
	}
	out := Output{
		StoryID: r.StoryID,
		Analysis: feed.Analysis{
			Title: title, Summary: summary, Why: textutil.Sentence(r.Why), Kind: kind,
			Facts: textutil.CleanList(r.Facts, 5, false), NewFacts: textutil.CleanList(r.NewFacts, 5, false),
			Next: feed.CleanNext(r.Next, feed.MaxNext),
		},
		Significance: max(0, min(100, r.Significance)),
		Topics:       []string{},
		Entities:     textutil.CleanList(r.Entities, 8, true),
		Countries:    []string{},
	}
	for _, t := range r.Topics {
		if _, ok := feed.TopicByKey(t); ok && !slices.Contains(out.Topics, t) && len(out.Topics) < 3 {
			out.Topics = append(out.Topics, t)
		}
	}
	for _, c := range r.Countries {
		c = strings.ToUpper(strings.TrimSpace(c))
		if alpha2.MatchString(c) && !slices.Contains(out.Countries, c) {
			out.Countries = append(out.Countries, c)
		}
	}
	return out, true
}

// Parse sanitizes a response, keeping only stories that were asked for.
func Parse(resp rawResponse, asked []Input) map[int64]Output {
	want := map[int64]bool{}
	for _, in := range asked {
		want[in.ID] = true
	}
	out := map[int64]Output{}
	for _, r := range resp.Stories {
		if !want[r.StoryID] {
			continue
		}
		if o, ok := Sanitize(r); ok {
			out[r.StoryID] = o
		}
	}
	return out
}

// Run analyzes up to BatchLimit pending stories.
func (a *Analyzer) Run(ctx context.Context) (Result, error) {
	var res Result
	if a.Gov != nil {
		ok, err := a.Gov.Allow(ctx)
		if err != nil {
			return res, fmt.Errorf("budget: %w", err)
		}
		if !ok {
			a.Log.Warn("analyze skipped: monthly AI budget reached")
			return res, nil
		}
	}
	pending, err := a.Pending(ctx, BatchLimit)
	if err != nil {
		return res, err
	}
	res.Pending = len(pending)
	sys := SystemPrompt()
	for _, chunk := range Chunks(pending, ChunkSize) {
		outs, calls, err := a.analyzeChunk(ctx, sys, chunk)
		res.Calls += calls
		if err != nil {
			return res, err
		}
		for _, in := range chunk {
			o, ok := outs[in.ID]
			if !ok {
				// Answered without this story (or refused it): park it until it doubles, so it isn't retried forever.
				if err := a.skip(ctx, in); err != nil {
					return res, err
				}
				res.Skipped++
				continue
			}
			if err := a.save(ctx, in, o); err != nil {
				return res, err
			}
			res.Analyzed++
			if in.Prev != nil {
				res.Reanalyzed = append(res.Reanalyzed, in.ID)
			}
		}
	}
	a.Log.Info("analyze run", "pending", res.Pending, "analyzed", res.Analyzed, "skipped", res.Skipped, "calls", res.Calls)
	return res, nil
}

// analyzeChunk calls the model for a chunk; a refused chunk is retried story by story.
func (a *Analyzer) analyzeChunk(ctx context.Context, sys string, chunk []Input) (map[int64]Output, int, error) {
	var resp rawResponse
	err := a.LLM.JSON(ctx, llm.Call{
		Stage: "analyze", Model: a.Model, System: sys, User: Material(chunk), Schema: Schema, MaxTokens: 8000,
	}, &resp)
	if err == nil {
		return Parse(resp, chunk), 1, nil
	}
	if !errors.Is(err, llm.ErrRefused) && !errors.Is(err, llm.ErrTruncated) {
		return nil, 1, err
	}
	if len(chunk) == 1 {
		a.Log.Warn("analysis declined for story", "story_id", chunk[0].ID, "err", err)
		return map[int64]Output{}, 1, nil // the caller parks it
	}
	calls := 1
	out := map[int64]Output{}
	for _, one := range chunk {
		got, n, err := a.analyzeChunk(ctx, sys, []Input{one})
		calls += n
		if err != nil {
			return nil, calls, err
		}
		for k, v := range got {
			out[k] = v
		}
	}
	return out, calls, nil
}

// Pending loads up to limit stories past the analysis threshold, with their best articles.
func (a *Analyzer) Pending(ctx context.Context, limit int) ([]Input, error) {
	rows, err := a.Pool.Query(ctx, `
		SELECT s.id, s.article_count, s.analysis
		FROM stories s
		WHERE s.last_seen > now() - interval '48 hours'
		  AND ((s.analyzed_at IS NULL AND ((s.article_count >= 2 AND s.source_count >= 2)
		         OR EXISTS (SELECT 1 FROM articles a WHERE a.story_id = s.id AND a.source_rank BETWEEN 1 AND $2)))
		    OR (s.analyzed_at IS NOT NULL AND s.article_count >= 2 * greatest(s.analyzed_article_count, 1)))
		ORDER BY s.article_count DESC, s.last_seen DESC
		LIMIT $1`, limit, 2000)
	if err != nil {
		return nil, fmt.Errorf("pending stories: %w", err)
	}
	var out []Input
	for rows.Next() {
		var in Input
		var prev []byte
		if err := rows.Scan(&in.ID, &in.ArticleCount, &prev); err != nil {
			rows.Close()
			return nil, err
		}
		if len(prev) > 0 {
			var p feed.Analysis
			if json.Unmarshal(prev, &p) == nil && p.Summary != "" {
				in.Prev = &p
			}
		}
		out = append(out, in)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		arts, err := a.articles(ctx, out[i].ID)
		if err != nil {
			return nil, err
		}
		out[i].Articles = arts
	}
	return out, nil
}

// articles picks up to ArticlesPerStory articles from distinct sources: English first, then by source rank.
func (a *Analyzer) articles(ctx context.Context, storyID int64) ([]ArticleText, error) {
	rows, err := a.Pool.Query(ctx, `
		SELECT source_title, lang, title, body FROM (
		  SELECT DISTINCT ON (source_uri) source_uri, source_title, lang, title, body, source_rank
		  FROM articles WHERE story_id = $1
		  ORDER BY source_uri, (lang = 'eng') DESC, length(body) DESC
		) a
		ORDER BY (lang = 'eng') DESC, source_rank NULLS LAST, length(body) DESC
		LIMIT $2`, storyID, ArticlesPerStory)
	if err != nil {
		return nil, fmt.Errorf("story articles: %w", err)
	}
	defer rows.Close()
	var out []ArticleText
	for rows.Next() {
		var t ArticleText
		if err := rows.Scan(&t.Source, &t.Lang, &t.Title, &t.Body); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (a *Analyzer) save(ctx context.Context, in Input, o Output) error {
	b, err := json.Marshal(o.Analysis)
	if err != nil {
		return err
	}
	_, err = a.Pool.Exec(ctx, `
		UPDATE stories SET analysis = $2, topics = $3, entities = $4, countries = $5, significance = $6,
		  analyzed_at = $7, analyzed_article_count = $8
		WHERE id = $1`, in.ID, b, o.Topics, o.Entities, o.Countries, o.Significance, time.Now().UTC(), in.ArticleCount)
	if err != nil {
		return fmt.Errorf("save analysis: %w", err)
	}
	return nil
}

// skip parks a story the model did not answer for: analyzed_at is set (keeping any earlier analysis) so the
// story is only retried after it doubles again.
func (a *Analyzer) skip(ctx context.Context, in Input) error {
	_, err := a.Pool.Exec(ctx, `UPDATE stories SET analyzed_at = now(), analyzed_article_count = $2 WHERE id = $1`, in.ID, in.ArticleCount)
	if err != nil {
		return fmt.Errorf("skip story: %w", err)
	}
	return nil
}
