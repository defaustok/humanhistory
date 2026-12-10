// Package briefing writes "where things stand" for one interest scope (Opus, in English, shared by everyone who
// follows the scope) and decides when it is stale.
package briefing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/localize"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

const (
	// Window is how far back a briefing looks.
	Window = 72 * time.Hour
	// MaxStories is how many stories one briefing reads.
	MaxStories = 10
	// MinStories: a scope with fewer stories in the window gets no briefing.
	MinStories = 3
	// MinSignificance drops what the triage rates trivial or promotional (its scale puts those below 15).
	MinSignificance = 15
	// RefreshSignificance is the triage's "notable" floor: only stories at least this significant can move where
	// an area stands, so only they count toward a refresh. Minor and niche stories (15–39) would otherwise trigger
	// an Opus rewrite every few hours in busy areas without changing the picture.
	RefreshSignificance = 40
	// RefreshNew significant stories missing from the latest briefing, and RefreshAge since it was written,
	// make it stale.
	RefreshNew = 2
	RefreshAge = 3 * time.Hour
	// ViewedWindow: only scopes someone opened this recently are refreshed in the background.
	ViewedWindow = 24 * time.Hour
	// KeepVersions is how many briefings per scope prune keeps.
	KeepVersions = 5

	freshnessHalfLife = 24 * time.Hour
	prefilterLimit    = 600
	maxTokens         = 16000
	callTimeout       = 5 * time.Minute
	effort            = "medium"
	minForces         = 2
)

// ErrTooFew is returned for scopes with fewer than MinStories stories in the window.
var ErrTooFew = errors.New("not enough news in this scope")

// ErrUnusable is returned when the model's briefing has no summary or too few grounded forces.
var ErrUnusable = errors.New("briefing unusable")

// Scope names a briefing: "topic:<key>" is shared by everyone who follows the topic, "interest:<id>" belongs to
// one custom interest.
func Scope(in profile.Interest) string {
	if in.Kind == "topic" {
		return "topic:" + in.TopicKey
	}
	return "interest:" + strconv.FormatInt(in.ID, 10)
}

// Area is what a scope covers.
type Area struct {
	Scope    string
	Name     string
	Hint     string
	Interest profile.Interest // the stories are matched as for this interest
}

// Resolve turns a scope into its area. Unknown topics and deleted interests are store.ErrNotFound.
func Resolve(ctx context.Context, pool *pgxpool.Pool, scope string) (Area, error) {
	kind, rest, _ := strings.Cut(scope, ":")
	switch kind {
	case "topic":
		t, ok := feed.TopicByKey(rest)
		if !ok {
			return Area{}, fmt.Errorf("scope %s: %w", scope, store.ErrNotFound)
		}
		return Area{Scope: scope, Name: t.Label.EN, Hint: t.Hint, Interest: profile.Interest{Kind: "topic", TopicKey: rest}}, nil
	case "interest":
		id, err := strconv.ParseInt(rest, 10, 64)
		if err != nil {
			return Area{}, fmt.Errorf("scope %s: %w", scope, store.ErrNotFound)
		}
		in, err := (&profile.Repo{Pool: pool}).Interest(ctx, id)
		if err != nil {
			return Area{}, fmt.Errorf("scope %s: %w", scope, err)
		}
		hint := "the reader's own words"
		if len(in.Keywords) > 0 {
			hint = "means: " + strings.Join(in.Keywords, ", ")
		}
		return Area{Scope: scope, Name: in.Label, Hint: hint, Interest: in}, nil
	}
	return Area{}, fmt.Errorf("scope %s: %w", scope, store.ErrNotFound)
}

// Candidates returns the analyzed stories of the area in the window that are not trivial, best first: significance
// weighted by freshness, so a big story from two days ago still beats a minor one from this morning.
func Candidates(ctx context.Context, q feed.Querier, a Area, now time.Time) ([]feed.Story, error) {
	var topic *string
	if a.Interest.Kind == "topic" {
		topic = &a.Interest.TopicKey
	}
	rows, err := q.Query(ctx, `
		SELECT id, analysis, topics, entities, significance, last_seen, analyzed_at FROM stories
		WHERE analysis IS NOT NULL AND analyzed_at IS NOT NULL AND last_seen > $1 AND significance >= $2
		  AND ($3::text IS NULL OR topics @> ARRAY[$3::text])
		ORDER BY significance DESC, last_seen DESC
		LIMIT $4`, now.Add(-Window), MinSignificance, topic, prefilterLimit)
	if err != nil {
		return nil, fmt.Errorf("briefing stories: %w", err)
	}
	defer rows.Close()
	var out []feed.Story
	for rows.Next() {
		var s feed.Story
		var raw []byte
		if err := rows.Scan(&s.ID, &raw, &s.Topics, &s.Entities, &s.Significance, &s.LastSeen, &s.AnalyzedAt); err != nil {
			return nil, err
		}
		if json.Unmarshal(raw, &s.Analysis) != nil || s.Analysis.Title == "" {
			continue
		}
		if _, match := feed.MatchInterests(s, []profile.Interest{a.Interest}); match > 0 {
			out = append(out, s)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	score := func(s feed.Story) float64 {
		return float64(s.Significance) * (0.5 + 0.5*math.Pow(0.5, now.Sub(s.LastSeen).Hours()/freshnessHalfLife.Hours()))
	}
	sort.SliceStable(out, func(i, j int) bool { return score(out[i]) > score(out[j]) })
	return out, nil
}

// Due reports whether a scope needs a new briefing: none exists yet, or the latest is at least RefreshAge old and
// RefreshNew significant stories have been analyzed since that it doesn't cover.
func Due(prev *Stored, cands []feed.Story, now time.Time) bool {
	if len(cands) < MinStories {
		return false
	}
	if prev == nil {
		return true
	}
	if now.Sub(prev.CreatedAt) < RefreshAge {
		return false
	}
	n := 0
	for _, s := range cands {
		if s.Significance >= RefreshSignificance && s.AnalyzedAt.After(prev.CreatedAt) && !slices.Contains(prev.StoryIDs, s.ID) {
			n++
		}
	}
	return n >= RefreshNew
}

// Stored is a saved briefing version.
type Stored struct {
	ID        int64
	Scope     string
	Version   int
	Content   feed.Briefing
	StoryIDs  []int64
	CreatedAt time.Time
}

// Latest returns a scope's newest briefing, or nil when it has none.
func Latest(ctx context.Context, q feed.Querier, scope string) (*Stored, error) {
	s := Stored{Scope: scope}
	var raw []byte
	err := q.QueryRow(ctx, `SELECT id, version, content, story_ids, created_at FROM briefings WHERE scope = $1
		ORDER BY version DESC LIMIT 1`, scope).Scan(&s.ID, &s.Version, &raw, &s.StoryIDs, &s.CreatedAt)
	if err := store.NoRows(err); errors.Is(err, store.ErrNotFound) {
		return nil, nil
	} else if err != nil {
		return nil, fmt.Errorf("latest briefing: %w", err)
	}
	if err := json.Unmarshal(raw, &s.Content); err != nil {
		return nil, fmt.Errorf("briefing content: %w", err)
	}
	s.CreatedAt = s.CreatedAt.UTC()
	return &s, nil
}

// Input is one story as the briefing reads it: its explainer when it has one, else its triage.
type Input struct {
	feed.Story
	Explainer *feed.Explainer
}

// Material renders the area, its stories and the previous briefing for the model.
func Material(a Area, stories []Input, prev *Stored, now time.Time) string {
	var b strings.Builder
	fmt.Fprintf(&b, "<today>%s</today>\n\n<area name=%q>%s</area>\n\n", now.Format("Monday, 2 January 2006"), a.Name, a.Hint)
	if prev != nil {
		pj, _ := json.Marshal(prev.Content)
		fmt.Fprintf(&b, "<previous_briefing written=%q>\n%s\n</previous_briefing>\n\n", prev.CreatedAt.Format("2006-01-02 15:04 UTC"), pj)
	}
	b.WriteString("<stories>\n")
	for _, s := range stories {
		age := max(1, int(now.Sub(s.LastSeen).Hours()+0.5))
		fmt.Fprintf(&b, "<story id=\"%d\" age=\"%dh\" significance=\"%d\">\ntitle: %s\n", s.ID, age, s.Significance, s.Analysis.Title)
		if e := s.Explainer; e != nil {
			fmt.Fprintf(&b, "what_happened: %s\nwhy_it_matters: %s\n", e.WhatHappened, e.WhyItMatters)
			for _, c := range e.Consequences {
				fmt.Fprintf(&b, "consequence (%s, %s, %s): %s\n", c.Likelihood, c.Horizon, c.Who, c.Text)
			}
			for _, w := range e.Watch {
				fmt.Fprintf(&b, "watch: %s\n", w)
			}
			for _, u := range e.Unclear {
				fmt.Fprintf(&b, "unclear: %s\n", u)
			}
		} else {
			fmt.Fprintf(&b, "summary: %s\n", s.Analysis.Summary)
			for _, f := range s.Analysis.Facts {
				fmt.Fprintf(&b, "fact: %s\n", f)
			}
			if s.Analysis.Why != "" {
				fmt.Fprintf(&b, "why: %s\n", s.Analysis.Why)
			}
			for _, n := range s.Analysis.Next {
				fmt.Fprintf(&b, "next (%s, %s): %s\n", n.Likelihood, n.Horizon, n.Text)
			}
		}
		b.WriteString("</story>\n")
	}
	b.WriteString("</stories>\n")
	return b.String()
}

// Sanitize validates the model's briefing against the stories it was given: unknown story ids are dropped, forces
// left without stories go, and every cited story gets a title (the triage title when the model gave none).
func Sanitize(raw feed.Briefing, stories []Input) (feed.Briefing, bool) {
	titles := map[int64]string{}
	for _, s := range stories {
		titles[s.ID] = s.Analysis.Title
	}
	out := feed.Briefing{
		Summary: textutil.Squash(raw.Summary), Forces: []feed.Force{}, StoryTitles: []feed.StoryTitle{},
		Changed: textutil.CleanList(raw.Changed, feed.MaxListItems, false), Watch: textutil.CleanList(raw.Watch, feed.MaxListItems, false),
	}
	var cited []int64
	for _, f := range raw.Forces {
		f.Title, f.Explanation = textutil.Squash(f.Title), textutil.Squash(f.Explanation)
		var ids []int64
		for _, id := range f.StoryIDs {
			if _, ok := titles[id]; ok && !slices.Contains(ids, id) && len(ids) < feed.MaxForceStories {
				ids = append(ids, id)
			}
		}
		if f.Title == "" || f.Explanation == "" || !slices.Contains(feed.Trends, f.Trend) || len(ids) == 0 || len(out.Forces) == feed.MaxForces {
			continue
		}
		f.StoryIDs = ids
		out.Forces = append(out.Forces, f)
		for _, id := range ids {
			if !slices.Contains(cited, id) {
				cited = append(cited, id)
			}
		}
	}
	for _, t := range raw.StoryTitles {
		if title := textutil.Squash(t.Title); title != "" && slices.Contains(cited, t.StoryID) {
			titles[t.StoryID] = title
		}
	}
	for _, id := range cited {
		out.StoryTitles = append(out.StoryTitles, feed.StoryTitle{StoryID: id, Title: titles[id]})
	}
	return out, out.Summary != "" && len(out.Forces) >= minForces
}

// Writer runs the brief_scope job.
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

// Brief writes the scope's next briefing. It returns llm.ErrDeferred when the deep budget is used up and ErrTooFew
// for scopes with too little news.
func (w *Writer) Brief(ctx context.Context, scope string) (*Stored, error) {
	if err := llm.Gate(ctx, w.Budget); err != nil {
		return nil, err
	}
	now := w.now()
	area, err := Resolve(ctx, w.Pool, scope)
	if err != nil {
		return nil, err
	}
	cands, err := Candidates(ctx, w.Pool, area, now)
	if err != nil {
		return nil, err
	}
	if len(cands) < MinStories {
		return nil, ErrTooFew
	}
	stories, err := withExplainers(ctx, w.Pool, cands[:min(len(cands), MaxStories)])
	if err != nil {
		return nil, err
	}
	prev, err := Latest(ctx, w.Pool, scope)
	if err != nil {
		return nil, err
	}
	var raw feed.Briefing
	if err := w.LLM.JSON(ctx, llm.Call{
		Stage: "briefing", Model: w.Model, System: prompts.Briefing, User: Material(area, stories, prev, now), Schema: feed.BriefingSchema,
		MaxTokens: maxTokens, Thinking: true, Effort: effort, Timeout: callTimeout, Fallback: true,
	}, &raw); err != nil {
		return nil, err
	}
	content, ok := Sanitize(raw, stories)
	if !ok {
		return nil, fmt.Errorf("scope %s: %w", scope, ErrUnusable)
	}
	s, err := w.save(ctx, scope, content, stories)
	if err != nil {
		return nil, err
	}
	w.Log.Info("briefed", "scope", scope, "version", s.Version, "stories", len(stories), "forces", len(content.Forces))
	return s, nil
}

// withExplainers attaches each story's latest explainer.
func withExplainers(ctx context.Context, q feed.Querier, stories []feed.Story) ([]Input, error) {
	ids := make([]int64, 0, len(stories))
	for _, s := range stories {
		ids = append(ids, s.ID)
	}
	rows, err := q.Query(ctx, `SELECT DISTINCT ON (story_id) story_id, content FROM story_explainers
		WHERE story_id = ANY($1) ORDER BY story_id, version DESC`, ids)
	if err != nil {
		return nil, fmt.Errorf("briefing explainers: %w", err)
	}
	defer rows.Close()
	by := map[int64]*feed.Explainer{}
	for rows.Next() {
		var id int64
		var raw []byte
		if err := rows.Scan(&id, &raw); err != nil {
			return nil, err
		}
		var e feed.Explainer
		if json.Unmarshal(raw, &e) == nil {
			by[id] = &e
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]Input, 0, len(stories))
	for _, s := range stories {
		out = append(out, Input{Story: s, Explainer: by[s.ID]})
	}
	return out, nil
}

func (w *Writer) save(ctx context.Context, scope string, content feed.Briefing, stories []Input) (*Stored, error) {
	b, err := json.Marshal(content)
	if err != nil {
		return nil, err
	}
	s := &Stored{Scope: scope, Content: content}
	for _, in := range stories {
		s.StoryIDs = append(s.StoryIDs, in.ID)
	}
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tx.QueryRow(ctx, `
		INSERT INTO briefings (scope, version, model, content, story_ids)
		VALUES ($1, coalesce((SELECT max(version) FROM briefings WHERE scope = $1), 0) + 1, $2, $3, $4)
		RETURNING id, version, created_at`, scope, w.Model, b, s.StoryIDs).Scan(&s.ID, &s.Version, &s.CreatedAt); err != nil {
		return nil, fmt.Errorf("save briefing: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE briefing_scopes SET requested_at = NULL WHERE scope = $1`, scope); err != nil {
		return nil, err
	}
	return s, tx.Commit(ctx)
}

// Viewed records that a reader opened the scope's briefing, which keeps it refreshed in the background. It returns
// when the scope's next briefing was asked for, nil when no request is open.
func Viewed(ctx context.Context, q feed.Querier, scope string) (*time.Time, error) {
	var requested *time.Time
	err := q.QueryRow(ctx, `INSERT INTO briefing_scopes (scope, last_viewed_at) VALUES ($1, now())
		ON CONFLICT (scope) DO UPDATE SET last_viewed_at = now() RETURNING requested_at`, scope).Scan(&requested)
	return requested, err
}

// Requested marks a scope's briefing as being written ("preparing" for feed.ExplainRequestTTL).
func Requested(ctx context.Context, q feed.Querier, scope string) error {
	_, err := q.Exec(ctx, `INSERT INTO briefing_scopes (scope, requested_at) VALUES ($1, now())
		ON CONFLICT (scope) DO UPDATE SET requested_at = now()`, scope)
	return err
}

// Targets returns the non-English languages and styles of the scope's followers, so their view of a new briefing
// is written before they open it.
func Targets(ctx context.Context, q feed.Querier, scope string) ([]localize.Target, error) {
	rows, err := q.Query(ctx, `SELECT DISTINCT p.language, p.style FROM interests i JOIN profiles p ON p.user_id = i.user_id
		WHERE p.language <> 'en'
		  AND $1 = CASE WHEN i.kind = 'topic' THEN 'topic:' || i.topic_key ELSE 'interest:' || i.id END
		ORDER BY 1, 2`, scope)
	if err != nil {
		return nil, fmt.Errorf("briefing targets: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (localize.Target, error) {
		var t localize.Target
		err := row.Scan(&t.Lang, &t.Style)
		return t, err
	})
}

// DueScopes returns the scopes viewed within ViewedWindow whose briefing is missing or stale.
func DueScopes(ctx context.Context, pool *pgxpool.Pool, now time.Time) ([]string, error) {
	rows, err := pool.Query(ctx, `SELECT scope FROM briefing_scopes WHERE last_viewed_at > $1 ORDER BY scope`, now.Add(-ViewedWindow))
	if err != nil {
		return nil, fmt.Errorf("viewed scopes: %w", err)
	}
	scopes, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, err
	}
	var due []string
	for _, scope := range scopes {
		area, err := Resolve(ctx, pool, scope)
		if errors.Is(err, store.ErrNotFound) {
			continue // a deleted custom interest; prune removes it
		}
		if err != nil {
			return nil, err
		}
		cands, err := Candidates(ctx, pool, area, now)
		if err != nil {
			return nil, err
		}
		prev, err := Latest(ctx, pool, scope)
		if err != nil {
			return nil, err
		}
		if Due(prev, cands, now) {
			due = append(due, scope)
		}
	}
	return due, nil
}

// Prune keeps the newest KeepVersions briefings per scope and drops the briefings and scopes of deleted custom
// interests. Views go with their briefings.
func Prune(ctx context.Context, q feed.Querier) (int64, error) {
	tag, err := q.Exec(ctx, `DELETE FROM briefings b
		WHERE b.version <= (SELECT max(version) FROM briefings x WHERE x.scope = b.scope) - $1
		   OR (b.scope LIKE 'interest:%' AND NOT EXISTS (SELECT 1 FROM interests i WHERE 'interest:' || i.id = b.scope))`, KeepVersions)
	if err != nil {
		return 0, fmt.Errorf("prune briefings: %w", err)
	}
	if _, err := q.Exec(ctx, `DELETE FROM briefing_scopes s WHERE s.scope LIKE 'interest:%'
		AND NOT EXISTS (SELECT 1 FROM interests i WHERE 'interest:' || i.id = s.scope)`); err != nil {
		return 0, fmt.Errorf("prune briefing scopes: %w", err)
	}
	return tag.RowsAffected(), nil
}
