// Package localize turns an English explainer or briefing into a reader's language and style (Haiku), once per
// language and style, cached. English readers get the original.
package localize

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"unicode"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

// Kinds of localized content.
const (
	KindExplainer = "explainer"
	KindBriefing  = "briefing"
)

// ErrMismatch is returned when a translation doesn't keep the original's structure.
var ErrMismatch = errors.New("localization changed the structure")

// Target is one reader language (ISO 639-1) and style.
type Target struct{ Lang, Style string }

// Passthrough reports whether readers of this language get the English original.
func (t Target) Passthrough() bool { return t.Lang == "en" }

// Key names one view: an explainer version (ID = story id) or a briefing (ID = briefing id, Version 0).
type Key struct {
	Kind    string
	ID      int64
	Version int
	Target
}

// Localizer runs the localize_view job.
type Localizer struct {
	Pool  *pgxpool.Pool
	LLM   llm.JSONCaller
	Model string
	Gov   llm.Allower // the monthly budget
	Log   *slog.Logger
}

// MergeExplainer lays a translation over the original: every list keeps the original's length, and labels come
// from the original by position. ok is false when the translation dropped or added items or lost its core.
func MergeExplainer(orig, tr feed.Explainer) (feed.Explainer, bool) {
	if len(tr.Consequences) != len(orig.Consequences) || len(tr.Terms) != len(orig.Terms) || len(tr.Context) != len(orig.Context) ||
		len(tr.Watch) != len(orig.Watch) || len(tr.Unclear) != len(orig.Unclear) {
		return feed.Explainer{}, false
	}
	for i := range tr.Consequences {
		tr.Consequences[i].Horizon, tr.Consequences[i].Likelihood = orig.Consequences[i].Horizon, orig.Consequences[i].Likelihood
	}
	if orig.WhatChanged == "" {
		tr.WhatChanged = ""
	}
	out, ok := tr.Clean()
	ok = ok && len(out.Consequences) == len(orig.Consequences) && len(out.Terms) == len(orig.Terms) &&
		len(out.Context) == len(orig.Context) && len(out.Watch) == len(orig.Watch) && len(out.Unclear) == len(orig.Unclear) &&
		(orig.WhatChanged == "") == (out.WhatChanged == "")
	return out, ok
}

// MergeBriefing lays a translated briefing over the original: trends, story ids and list lengths come from the
// original.
func MergeBriefing(orig, tr feed.Briefing) (feed.Briefing, bool) {
	if len(tr.Forces) != len(orig.Forces) || len(tr.StoryTitles) != len(orig.StoryTitles) ||
		len(tr.Changed) != len(orig.Changed) || len(tr.Watch) != len(orig.Watch) || strings.TrimSpace(tr.Summary) == "" {
		return feed.Briefing{}, false
	}
	for i, f := range orig.Forces {
		tr.Forces[i].Trend, tr.Forces[i].StoryIDs = f.Trend, f.StoryIDs
		if strings.TrimSpace(tr.Forces[i].Title) == "" || strings.TrimSpace(tr.Forces[i].Explanation) == "" {
			return feed.Briefing{}, false
		}
	}
	for i, s := range orig.StoryTitles {
		tr.StoryTitles[i].StoryID = s.StoryID
		if strings.TrimSpace(tr.StoryTitles[i].Title) == "" {
			tr.StoryTitles[i].Title = s.Title
		}
	}
	return tr, true
}

// Input renders the original and the target for the model.
func Input(kind string, original any, t Target) (string, error) {
	b, err := json.MarshalIndent(original, "", " ")
	if err != nil {
		return "", err
	}
	lang, _ := feed.LanguageByCode(t.Lang)
	return fmt.Sprintf("<target language=%q code=%q style=%q />\n\n<original kind=%q>\n%s\n</original>\n",
		lang.English, t.Lang, t.Style, kind, b), nil
}

// Run writes one view. A refusal, or a final attempt that still fails, stores the English original instead, so
// the reader gets the explanation in English rather than waiting forever.
func (l *Localizer) Run(ctx context.Context, k Key, lastTry bool) error {
	err := l.localize(ctx, k)
	if err == nil || errors.Is(err, llm.ErrDeferred) || errors.Is(err, store.ErrNotFound) || ctx.Err() != nil {
		return err
	}
	if !lastTry && !errors.Is(err, llm.ErrRefused) {
		return err
	}
	l.Log.Warn("localization failed; serving the English original", "kind", k.Kind, "id", k.ID, "lang", k.Lang, "style", k.Style, "err", err)
	orig, err := l.original(ctx, k)
	if err != nil {
		return err
	}
	return l.save(ctx, k, "original", orig)
}

func (l *Localizer) localize(ctx context.Context, k Key) error {
	if k.Passthrough() {
		return nil
	}
	if done, err := exists(ctx, l.Pool, k); err != nil || done {
		return err
	}
	if err := llm.Gate(ctx, l.Gov); err != nil {
		return err
	}
	orig, err := l.original(ctx, k)
	if err != nil {
		return err
	}
	user, err := Input(k.Kind, orig, k.Target)
	if err != nil {
		return err
	}
	call := llm.Call{Stage: "localize", Model: l.Model, System: prompts.Localize, User: user, MaxTokens: 16000,
		Thinking: true, Effort: "medium"}
	out, err := l.rewrite(ctx, call, orig)
	if err != nil {
		return err
	}
	// Haiku now and then leaves a word of another language in a Cyrillic text ("Actually", "długim", "Дök"); a
	// second try almost always comes back clean, so take whichever has fewer.
	if stray := StrayWords(orig, out); len(stray) > 0 {
		l.Log.Warn("stray words in localization; trying again", "kind", k.Kind, "id", k.ID, "lang", k.Lang, "words", stray)
		if again, err := l.rewrite(ctx, call, orig); err == nil && len(StrayWords(orig, again)) < len(stray) {
			out = again
		}
	}
	return l.save(ctx, k, l.Model, out)
}

// rewrite runs one localization call and lays the result over the original.
func (l *Localizer) rewrite(ctx context.Context, call llm.Call, orig any) (any, error) {
	switch o := orig.(type) {
	case feed.Explainer:
		var tr feed.Explainer
		call.Schema = feed.ExplainerSchema
		if err := l.LLM.JSON(ctx, call, &tr); err != nil {
			return nil, err
		}
		if merged, ok := MergeExplainer(o, tr); ok {
			return merged, nil
		}
	case feed.Briefing:
		var tr feed.Briefing
		call.Schema = feed.BriefingSchema
		if err := l.LLM.JSON(ctx, call, &tr); err != nil {
			return nil, err
		}
		if merged, ok := MergeBriefing(o, tr); ok {
			return merged, nil
		}
	}
	return nil, ErrMismatch
}

// StrayWords returns the words of a translation into a non-Latin script that contain Latin letters but don't occur
// in the original: leftovers of another language. Names and brands kept in Latin letters occur in the original.
// For a Latin-script translation it returns nil.
func StrayWords(original, translation any) []string {
	words := textWords(translation)
	latin, letters := 0, 0
	for _, w := range words {
		for _, r := range w {
			letters++
			if unicode.Is(unicode.Latin, r) {
				latin++
			}
		}
	}
	if latin*2 >= letters {
		return nil
	}
	known := textutil.Set(textWords(original))
	var out []string
	for _, w := range words {
		if !known[w] && strings.IndexFunc(w, isLatin) >= 0 && !slices.Contains(out, w) {
			out = append(out, w)
		}
	}
	return out
}

func isLatin(r rune) bool { return unicode.Is(unicode.Latin, r) }

// textWords returns the words of every string value in v.
func textWords(v any) []string {
	b, _ := json.Marshal(v)
	var tree any
	_ = json.Unmarshal(b, &tree)
	var out []string
	var walk func(any)
	walk = func(x any) {
		switch t := x.(type) {
		case string:
			out = append(out, strings.FieldsFunc(t, func(r rune) bool { return !unicode.IsLetter(r) })...)
		case []any:
			for _, e := range t {
				walk(e)
			}
		case map[string]any:
			for _, e := range t {
				walk(e)
			}
		}
	}
	walk(tree)
	return out
}

// original loads the English content a key refers to.
func (l *Localizer) original(ctx context.Context, k Key) (any, error) {
	var raw []byte
	var err error
	switch k.Kind {
	case KindExplainer:
		err = l.Pool.QueryRow(ctx, `SELECT content FROM story_explainers WHERE story_id = $1 AND version = $2`, k.ID, k.Version).Scan(&raw)
	case KindBriefing:
		err = l.Pool.QueryRow(ctx, `SELECT content FROM briefings WHERE id = $1`, k.ID).Scan(&raw)
	default:
		return nil, fmt.Errorf("localize kind %q: %w", k.Kind, store.ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("localize %s %d: %w", k.Kind, k.ID, store.NoRows(err))
	}
	if k.Kind == KindExplainer {
		var e feed.Explainer
		return e, json.Unmarshal(raw, &e)
	}
	var b feed.Briefing
	return b, json.Unmarshal(raw, &b)
}

func (l *Localizer) save(ctx context.Context, k Key, model string, content any) error {
	b, err := json.Marshal(content)
	if err != nil {
		return err
	}
	if k.Kind == KindExplainer {
		_, err = l.Pool.Exec(ctx, `INSERT INTO explainer_views (story_id, version, lang, style, model, content) VALUES ($1,$2,$3,$4,$5,$6)
			ON CONFLICT DO NOTHING`, k.ID, k.Version, k.Lang, k.Style, model, b)
	} else {
		_, err = l.Pool.Exec(ctx, `INSERT INTO briefing_views (briefing_id, lang, style, model, content) VALUES ($1,$2,$3,$4,$5)
			ON CONFLICT DO NOTHING`, k.ID, k.Lang, k.Style, model, b)
	}
	if err != nil {
		return fmt.Errorf("save %s view: %w", k.Kind, err)
	}
	return nil
}

func exists(ctx context.Context, q feed.Querier, k Key) (bool, error) {
	var ok bool
	var err error
	if k.Kind == KindExplainer {
		err = q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM explainer_views WHERE story_id = $1 AND version = $2 AND lang = $3 AND style = $4)`,
			k.ID, k.Version, k.Lang, k.Style).Scan(&ok)
	} else {
		err = q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM briefing_views WHERE briefing_id = $1 AND lang = $2 AND style = $3)`,
			k.ID, k.Lang, k.Style).Scan(&ok)
	}
	return ok, err
}

// ExplainerView returns what a reader sees of an explainer version: the original for English readers, else the
// cached localization, or nil when it isn't written yet.
func ExplainerView(ctx context.Context, q feed.Querier, storyID int64, version int, original feed.Explainer, t Target) (*feed.Explainer, error) {
	if t.Passthrough() {
		return &original, nil
	}
	return cached[feed.Explainer](ctx, q, `SELECT content FROM explainer_views WHERE story_id = $1 AND version = $2 AND lang = $3 AND style = $4`,
		storyID, version, t.Lang, t.Style)
}

// BriefingView returns what a reader sees of a briefing (see ExplainerView).
func BriefingView(ctx context.Context, q feed.Querier, briefingID int64, original feed.Briefing, t Target) (*feed.Briefing, error) {
	if t.Passthrough() {
		return &original, nil
	}
	return cached[feed.Briefing](ctx, q, `SELECT content FROM briefing_views WHERE briefing_id = $1 AND lang = $2 AND style = $3`,
		briefingID, t.Lang, t.Style)
}

func cached[T any](ctx context.Context, q feed.Querier, sql string, args ...any) (*T, error) {
	var raw []byte
	if err := store.NoRows(q.QueryRow(ctx, sql, args...).Scan(&raw)); errors.Is(err, store.ErrNotFound) {
		return nil, nil
	} else if err != nil {
		return nil, fmt.Errorf("cached view: %w", err)
	}
	var v T
	if err := json.Unmarshal(raw, &v); err != nil {
		return nil, fmt.Errorf("cached view: %w", err)
	}
	return &v, nil
}

// StoryTargets returns the non-English languages and styles of readers who have a card for the story, so their
// explainer view can be written before they open it.
func StoryTargets(ctx context.Context, q feed.Querier, storyID int64) ([]Target, error) {
	rows, err := q.Query(ctx, `SELECT DISTINCT p.language, p.style FROM feed_items f JOIN profiles p ON p.user_id = f.user_id
		WHERE f.story_id = $1 AND NOT f.hidden AND p.language <> 'en' ORDER BY 1, 2`, storyID)
	if err != nil {
		return nil, fmt.Errorf("story targets: %w", err)
	}
	defer rows.Close()
	var out []Target
	for rows.Next() {
		var t Target
		if err := rows.Scan(&t.Lang, &t.Style); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}
