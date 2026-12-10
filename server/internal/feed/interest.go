package feed

import (
	"context"
	"log/slog"
	"strings"
	"time"
	"unicode"

	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/prompts"
)

const (
	maxInterestKeywords = 3
	maxKeywordWords     = 3
	maxKeywordChars     = 40
	maxConcepts         = 3
	wikiPrefix          = "http://en.wikipedia.org/wiki/"
)

// InterestSchema is the structured-output schema of the interest resolver.
var InterestSchema = map[string]any{
	"type": "object", "additionalProperties": false, "required": []string{"keywords", "wikipedia_titles"},
	"properties": map[string]any{
		"keywords":         map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
		"wikipedia_titles": map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
	},
}

// CleanTerms keeps at most 3 short keywords (Event Registry rejects long free-text keywords) and turns
// Wikipedia titles into concept URIs. When no keyword survives, a short label is used as the keyword.
func CleanTerms(keywords, titles []string, label string) (kw, uris []string) {
	kw, uris = []string{}, []string{}
	ok := func(k string) bool {
		return k != "" && len(k) <= maxKeywordChars && len(strings.Fields(k)) <= maxKeywordWords
	}
	for _, k := range keywords {
		k = strings.Join(strings.Fields(strings.Trim(k, `"'`)), " ")
		if ok(k) && !containsFold(kw, k) && len(kw) < maxInterestKeywords {
			kw = append(kw, k)
		}
	}
	if len(kw) == 0 {
		if l := strings.Join(strings.Fields(label), " "); ok(l) {
			kw = append(kw, l)
		}
	}
	for _, t := range titles {
		t = strings.TrimSpace(t)
		if t == "" || strings.ContainsAny(t, "#?/") || len(uris) == maxConcepts {
			continue
		}
		r := []rune(t)
		r[0] = unicode.ToUpper(r[0])
		u := wikiPrefix + strings.ReplaceAll(string(r), " ", "_")
		if !containsFold(uris, u) {
			uris = append(uris, u)
		}
	}
	return kw, uris
}

func containsFold(xs []string, s string) bool {
	for _, x := range xs {
		if strings.EqualFold(x, s) {
			return true
		}
	}
	return false
}

// Resolver turns a custom interest label into English search keywords and Wikipedia concept URIs.
type Resolver struct {
	Profiles *profile.Repo
	LLM      llm.JSONCaller // nil = label-only fallback
	Model    string
	Budget   *Budget
	Log      *slog.Logger
}

// Resolve resolves one custom interest. Without AI (or over budget) the label itself becomes the keyword.
func (r *Resolver) Resolve(ctx context.Context, interestID int64) error {
	in, err := r.Profiles.Interest(ctx, interestID)
	if err != nil {
		return err
	}
	if in.Kind != "custom" {
		return nil
	}
	var out struct {
		Keywords []string `json:"keywords"`
		Titles   []string `json:"wikipedia_titles"`
	}
	useAI := r.LLM != nil
	if useAI {
		ok, err := r.Budget.UserAllowed(ctx, in.UserID, time.Now())
		useAI = err == nil && ok
	}
	if useAI {
		if err := r.LLM.JSON(ctx, llm.Call{
			Stage: "interest", Model: r.Model, System: prompts.Interest, User: "Interest: " + in.Label,
			Schema: InterestSchema, MaxTokens: 400, UserID: in.UserID,
		}, &out); err != nil {
			r.Log.Warn("interest resolve failed, using the label", "interest", interestID, "err", err)
		}
	}
	kw, uris := CleanTerms(out.Keywords, out.Titles, in.Label)
	r.Log.Info("interest resolved", "interest", interestID, "keywords", kw, "concepts", uris)
	return r.Profiles.SetInterestTerms(ctx, interestID, kw, uris)
}
