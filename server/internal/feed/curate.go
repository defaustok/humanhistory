package feed

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/prompts"
)

// MaxPicks is the most cards one curation writes.
const MaxPicks = 12

// MaxTopPicks is the most "top" priority cards per curation.
const MaxTopPicks = 3

// ErrBudget is returned when the user's daily or the global monthly AI budget is used up.
var ErrBudget = errors.New("ai budget exhausted")

// ErrNotOnboarded is returned for users without a finished onboarding.
var ErrNotOnboarded = errors.New("user not onboarded")

// Allower is the monthly budget check.
type Allower interface {
	Allow(ctx context.Context) (bool, error)
}

// Budget combines the per-user daily cap with the global monthly governor.
type Budget struct {
	Store       *store.Store
	DailyCapUSD float64
	Gov         Allower
}

// UserAllowed reports whether a user may spend more AI money today.
func (b *Budget) UserAllowed(ctx context.Context, userID string, now time.Time) (bool, error) {
	if b == nil {
		return true, nil
	}
	if b.Gov != nil {
		ok, err := b.Gov.Allow(ctx)
		if err != nil || !ok {
			return false, err
		}
	}
	if b.DailyCapUSD <= 0 || b.Store == nil {
		return true, nil
	}
	spent, err := b.Store.UserSpendSince(ctx, userID, llm.DayStart(now))
	if err != nil {
		return false, fmt.Errorf("user spend: %w", err)
	}
	return spent < b.DailyCapUSD, nil
}

// Curator turns candidates into a user's feed cards.
type Curator struct {
	Store    *store.Store
	Profiles *profile.Repo
	LLM      llm.JSONCaller
	Model    string
	Budget   *Budget
	Log      *slog.Logger
	Now      func() time.Time
}

func (c *Curator) now() time.Time {
	if c.Now != nil {
		return c.Now().UTC()
	}
	return time.Now().UTC()
}

// CurateResult summarizes one curation.
type CurateResult struct {
	Stories, Candidates, Picks, Written int
}

// Pick is one validated card from the model.
type Pick struct {
	StoryID    int64
	InterestID int64 // 0 = none
	Headline   string
	Body       string
	Focus      string
	Priority   string
	Version    int
	Basis      Story
}

// CurateSchema is the structured-output schema of a curation call.
var CurateSchema = map[string]any{
	"type": "object", "additionalProperties": false, "required": []string{"picks"},
	"properties": map[string]any{
		"picks": map[string]any{
			"type": "array",
			"items": map[string]any{
				"type": "object", "additionalProperties": false,
				"required": []string{"story_id", "interest_id", "headline", "body", "focus", "priority"},
				"properties": map[string]any{
					"story_id":    map[string]any{"type": "integer"},
					"interest_id": map[string]any{"type": "integer", "description": "the reader's interest id, or 0 when none"},
					"headline":    map[string]any{"type": "string"},
					"body":        map[string]any{"type": "string"},
					"focus":       map[string]any{"type": "string"},
					"priority":    map[string]any{"type": "string", "enum": []string{"top", "normal"}},
				},
			},
		},
	},
}

type rawPick struct {
	StoryID    int64  `json:"story_id"`
	InterestID int64  `json:"interest_id"`
	Headline   string `json:"headline"`
	Body       string `json:"body"`
	Focus      string `json:"focus"`
	Priority   string `json:"priority"`
}

type rawPicks struct {
	Picks []rawPick `json:"picks"`
}

// CurateSystemPrompt is the curation prompt with the style presets appended.
func CurateSystemPrompt() string {
	var b strings.Builder
	b.WriteString(prompts.Curate)
	b.WriteString("\nStyle presets (the reader's profile names one):\n")
	for _, s := range Styles {
		fmt.Fprintf(&b, "- %s: %s Body: %s sentences.\n", s.Key, s.Instructions, s.Sentences)
	}
	return b.String()
}

// CurateInput renders the reader and the candidates for the model.
func CurateInput(r Reader, cands []Candidate, now time.Time) string {
	lang, _ := LanguageByCode(r.Profile.Language)
	style, _ := StyleByKey(r.Profile.Style)
	var b strings.Builder
	b.WriteString("<reader>\n")
	fmt.Fprintf(&b, "language: %s (%s). Write headline, body and focus in %s.\n", lang.English, lang.Code, lang.English)
	if r.Profile.Country != "" {
		fmt.Fprintf(&b, "home country: %s (%s)\n", CountryName(r.Profile.Country), r.Profile.Country)
	}
	fmt.Fprintf(&b, "style: %s. %s Body: %s sentences.\n", style.Key, style.Instructions, style.Sentences)
	b.WriteString("</reader>\n\n<interests>\n")
	if len(r.Interests) == 0 {
		b.WriteString("(none yet)\n")
	}
	for _, in := range r.Interests {
		if in.Kind == "topic" {
			t, _ := TopicByKey(in.TopicKey)
			fmt.Fprintf(&b, "- id %d: %s (topic %q: %s)\n", in.ID, t.Label.EN, in.TopicKey, t.Hint)
		} else {
			fmt.Fprintf(&b, "- id %d: %q (the reader's own words", in.ID, in.Label)
			if len(in.Keywords) > 0 {
				fmt.Fprintf(&b, "; means: %s", strings.Join(in.Keywords, ", "))
			}
			b.WriteString(")\n")
		}
	}
	b.WriteString("</interests>\n\n<memo>\n")
	if m := strings.TrimSpace(r.Profile.Memo); m != "" {
		b.WriteString(m + "\n")
	} else {
		b.WriteString("(nothing learned yet)\n")
	}
	b.WriteString("</memo>\n\n<candidates>\n")
	for _, c := range cands {
		age := now.Sub(c.LastSeen).Round(time.Hour)
		if age < time.Hour {
			age = time.Hour
		}
		fmt.Fprintf(&b, "<story id=\"%d\" age=\"%dh\" significance=\"%d\" kind=%q topics=%q", c.ID, int(age.Hours()),
			c.Significance, c.Analysis.Kind, strings.Join(c.Topics, ","))
		if c.InterestID != 0 {
			fmt.Fprintf(&b, " matches_interest=\"%d\"", c.InterestID)
		}
		if len(c.Countries) > 0 {
			fmt.Fprintf(&b, " countries=%q", strings.Join(c.Countries, ","))
		}
		if c.IsUpdate() {
			b.WriteString(` update="true"`)
		}
		b.WriteString(">\n")
		fmt.Fprintf(&b, "title: %s\nsummary: %s\n", c.Analysis.Title, c.Analysis.Summary)
		for _, f := range c.Analysis.Facts {
			fmt.Fprintf(&b, "fact: %s\n", f)
		}
		if c.IsUpdate() {
			for _, f := range c.Analysis.NewFacts {
				fmt.Fprintf(&b, "new_fact: %s\n", f)
			}
		}
		if c.Analysis.Why != "" {
			fmt.Fprintf(&b, "why: %s\n", c.Analysis.Why)
		}
		b.WriteString("</story>\n")
	}
	b.WriteString("</candidates>\n")
	return b.String()
}

// ValidatePicks keeps picks for known candidates (once each), trims text, fixes interest IDs and caps priorities.
func ValidatePicks(raw []rawPick, cands []Candidate, interests []profile.Interest) []Pick {
	byID := make(map[int64]Candidate, len(cands))
	for _, c := range cands {
		byID[c.ID] = c
	}
	known := map[int64]bool{}
	for _, in := range interests {
		known[in.ID] = true
	}
	seen := map[int64]bool{}
	tops := 0
	var out []Pick
	for _, r := range raw {
		c, ok := byID[r.StoryID]
		if !ok || seen[r.StoryID] {
			continue
		}
		headline, body := strings.TrimSpace(r.Headline), strings.TrimSpace(r.Body)
		if headline == "" || body == "" {
			continue
		}
		seen[r.StoryID] = true
		interest := r.InterestID
		if !known[interest] {
			interest = c.InterestID
		}
		prio := "normal"
		if r.Priority == "top" && tops < MaxTopPicks {
			prio = "top"
			tops++
		}
		out = append(out, Pick{
			StoryID: c.ID, InterestID: interest, Headline: headline, Body: body, Focus: strings.TrimSpace(r.Focus),
			Priority: prio, Version: c.PrevVersion + 1, Basis: c.Story,
		})
		if len(out) == MaxPicks {
			break
		}
	}
	return out
}

// LoadReader loads the profile, interests and affinities of a user.
func LoadReader(ctx context.Context, profiles *profile.Repo, userID string, now time.Time) (Reader, error) {
	p, err := profiles.Get(ctx, userID)
	if err != nil {
		return Reader{}, err
	}
	if !p.Onboarded() {
		return Reader{}, ErrNotOnboarded
	}
	interests, err := profiles.Interests(ctx, userID)
	if err != nil {
		return Reader{}, err
	}
	aff, err := LoadAffinities(ctx, profiles.Pool, userID, now)
	if err != nil {
		return Reader{}, err
	}
	return Reader{Profile: *p, Interests: interests, Affinities: aff}, nil
}

// Curate refreshes one user's feed: score candidates, ask the model for picks, write the cards.
func (c *Curator) Curate(ctx context.Context, userID string) (CurateResult, error) {
	var res CurateResult
	now := c.now()
	r, err := LoadReader(ctx, c.Profiles, userID, now)
	if err != nil {
		return res, err
	}
	ok, err := c.Budget.UserAllowed(ctx, userID, now)
	if err != nil {
		return res, err
	}
	if !ok {
		return res, ErrBudget
	}
	stories, err := LoadStories(ctx, c.Store.Pool, userID, r.Interests, now)
	if err != nil {
		return res, err
	}
	res.Stories = len(stories)
	cands := Rank(stories, r, now, MaxCandidates)
	res.Candidates = len(cands)
	if len(cands) == 0 {
		return res, c.Profiles.SetRefreshed(ctx, userID, now)
	}
	var raw rawPicks
	if err := c.LLM.JSON(ctx, llm.Call{
		Stage: "curate", Model: c.Model, System: CurateSystemPrompt(), User: CurateInput(r, cands, now),
		Schema: CurateSchema, MaxTokens: 12000, UserID: userID,
	}, &raw); err != nil {
		return res, err
	}
	picks := ValidatePicks(raw.Picks, cands, r.Interests)
	res.Picks = len(picks)
	n, err := c.write(ctx, userID, picks)
	if err != nil {
		return res, err
	}
	res.Written = n
	if err := c.Profiles.SetRefreshed(ctx, userID, now); err != nil {
		return res, err
	}
	c.Log.Info("curated", "user", userID, "stories", res.Stories, "candidates", res.Candidates, "picks", res.Picks, "written", res.Written)
	return res, nil
}

// write inserts the cards in reverse order so the model's first pick gets the highest id (feeds sort newest first).
func (c *Curator) write(ctx context.Context, userID string, picks []Pick) (int, error) {
	tx, err := c.Store.Pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	n := 0
	for i := len(picks) - 1; i >= 0; i-- {
		p := picks[i]
		var interest *int64
		if p.InterestID != 0 {
			interest = &p.InterestID
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO feed_items (user_id, story_id, interest_id, version, headline, body, focus, priority, model,
			  basis_article_count, basis_analyzed_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
			ON CONFLICT (user_id, story_id, version) DO NOTHING`,
			userID, p.StoryID, interest, p.Version, p.Headline, p.Body, p.Focus, p.Priority, c.Model,
			p.Basis.AnalyzedArticleCount, p.Basis.AnalyzedAt)
		if err != nil {
			return 0, fmt.Errorf("insert feed item: %w", err)
		}
		n += int(tag.RowsAffected())
	}
	return n, tx.Commit(ctx)
}
