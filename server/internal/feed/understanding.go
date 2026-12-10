package feed

import (
	"slices"

	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// Horizons, Likelihoods and Trends are the labels the models must use (docs/API.md).
var (
	Horizons    = []string{"days", "weeks", "months", "years"}
	Likelihoods = []string{"likely", "possible", "unlikely"}
	Trends      = []string{"rising", "steady", "easing"}
)

// Next is a likely consequence on a card: triage writes them in English, curation in the reader's language.
type Next struct {
	Text       string `json:"text"`
	Horizon    string `json:"horizon"`
	Likelihood string `json:"likelihood"`
}

// Consequence is a labelled consequence in an explainer.
type Consequence struct {
	Text       string `json:"text"`
	Horizon    string `json:"horizon"`
	Likelihood string `json:"likelihood"`
	Who        string `json:"who"`
}

// Term is a jargon word with its plain-words meaning.
type Term struct {
	Term  string `json:"term"`
	Plain string `json:"plain"`
}

// Explainer is the full explanation of a story: English in story_explainers, localized in explainer_views.
type Explainer struct {
	WhatHappened string        `json:"what_happened"`
	WhyItMatters string        `json:"why_it_matters"`
	Consequences []Consequence `json:"consequences"`
	Context      []string      `json:"context"`
	Terms        []Term        `json:"terms"`
	Watch        []string      `json:"watch"`
	Unclear      []string      `json:"unclear"`
	WhatChanged  string        `json:"what_changed"` // "" on the first version
}

// Force is one driver of an area in a briefing.
type Force struct {
	Title       string  `json:"title"`
	Explanation string  `json:"explanation"`
	Trend       string  `json:"trend"`
	StoryIDs    []int64 `json:"story_ids"`
}

// StoryTitle is a plain headline for a story a briefing cites, for readers who have no card for it.
type StoryTitle struct {
	StoryID int64  `json:"story_id"`
	Title   string `json:"title"`
}

// Briefing is "where things stand" in one interest scope: English in briefings, localized in briefing_views.
type Briefing struct {
	Summary     string       `json:"summary"`
	Forces      []Force      `json:"forces"`
	Changed     []string     `json:"changed"`
	Watch       []string     `json:"watch"`
	StoryTitles []StoryTitle `json:"story_titles"`
}

// Array limits of the explainer and briefing (docs/API.md).
const (
	MaxNext         = 2
	MaxConsequences = 5
	MaxContext      = 3
	MaxTerms        = 5
	MaxListItems    = 3 // watch, unclear, changed
	MaxForces       = 5
	MaxForceStories = 4
	MaxWhoWords     = 6 // in English; a translation may need more words
)

// CleanNext keeps up to n consequences that have text and valid labels. The result is never nil.
func CleanNext(in []Next, n int) []Next {
	out := []Next{}
	for _, x := range in {
		x.Text = textutil.Squash(x.Text)
		if x.Text != "" && slices.Contains(Horizons, x.Horizon) && slices.Contains(Likelihoods, x.Likelihood) && len(out) < n {
			out = append(out, x)
		}
	}
	return out
}

// Clean trims an explainer and drops invalid items. ok is false when the core is missing: what happened, why it
// matters, or any consequence.
func (e Explainer) Clean() (Explainer, bool) {
	out := Explainer{
		WhatHappened: textutil.Squash(e.WhatHappened),
		WhyItMatters: textutil.Squash(e.WhyItMatters),
		Consequences: []Consequence{},
		Context:      textutil.CleanList(e.Context, MaxContext, false),
		Terms:        []Term{},
		Watch:        textutil.CleanList(e.Watch, MaxListItems, false),
		Unclear:      textutil.CleanList(e.Unclear, MaxListItems, false),
		WhatChanged:  textutil.Squash(e.WhatChanged),
	}
	for _, c := range e.Consequences {
		c.Text, c.Who = textutil.Squash(c.Text), textutil.Squash(c.Who)
		if c.Text != "" && slices.Contains(Horizons, c.Horizon) && slices.Contains(Likelihoods, c.Likelihood) &&
			len(out.Consequences) < MaxConsequences {
			out.Consequences = append(out.Consequences, c)
		}
	}
	for _, t := range e.Terms {
		t.Term, t.Plain = textutil.Squash(t.Term), textutil.Squash(t.Plain)
		if t.Term != "" && t.Plain != "" && len(out.Terms) < MaxTerms {
			out.Terms = append(out.Terms, t)
		}
	}
	ok := out.WhatHappened != "" && out.WhyItMatters != "" && len(out.Consequences) > 0
	return out, ok
}

var (
	strSchema  = map[string]any{"type": "string"}
	strsSchema = map[string]any{"type": "array", "items": strSchema}
)

func object(props map[string]any) map[string]any {
	req := make([]string, 0, len(props))
	for k := range props {
		req = append(req, k)
	}
	slices.Sort(req)
	return map[string]any{"type": "object", "additionalProperties": false, "required": req, "properties": props}
}

func enum(vals []string) map[string]any { return map[string]any{"type": "string", "enum": vals} }

// NextSchema is the structured-output schema of a list of Next items.
var NextSchema = map[string]any{"type": "array", "items": object(map[string]any{
	"text": strSchema, "horizon": enum(Horizons), "likelihood": enum(Likelihoods),
})}

// ExplainerSchema is the structured-output schema of an explainer (explain writes it, localize rewrites it).
var ExplainerSchema = object(map[string]any{
	"what_happened":  strSchema,
	"why_it_matters": strSchema,
	"consequences": map[string]any{"type": "array", "items": object(map[string]any{
		"text": strSchema, "horizon": enum(Horizons), "likelihood": enum(Likelihoods), "who": strSchema,
	})},
	"context":      strsSchema,
	"terms":        map[string]any{"type": "array", "items": object(map[string]any{"term": strSchema, "plain": strSchema})},
	"watch":        strsSchema,
	"unclear":      strsSchema,
	"what_changed": strSchema,
})

// BriefingSchema is the structured-output schema of a briefing (briefing writes it, localize rewrites it).
var BriefingSchema = object(map[string]any{
	"summary": strSchema,
	"forces": map[string]any{"type": "array", "items": object(map[string]any{
		"title": strSchema, "explanation": strSchema, "trend": enum(Trends),
		"story_ids": map[string]any{"type": "array", "items": map[string]any{"type": "integer"}},
	})},
	"changed":      strsSchema,
	"watch":        strsSchema,
	"story_titles": map[string]any{"type": "array", "items": object(map[string]any{"story_id": map[string]any{"type": "integer"}, "title": strSchema})},
})
