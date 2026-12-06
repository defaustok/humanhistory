// Package writer asks Claude (Opus 5.5 by default) to write the day's essay and validates it.
package writer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"

	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

// MaxTokens leaves room for adaptive thinking plus the JSON answer.
const MaxTokens = 32000

// Output is the writer's structured answer.
type Output struct {
	Title                 string   `json:"title"`
	Summary               string   `json:"summary"`
	Essay                 string   `json:"essay"`
	Tags                  []string `json:"tags"`
	Significance          int      `json:"significance"`
	SignificanceRationale string   `json:"significance_rationale"`
	QuietDay              bool     `json:"quiet_day"`
	StoryRefs             []int64  `json:"story_refs"`
}

// Schema is the structured-output schema.
var Schema = map[string]any{
	"type": "object", "additionalProperties": false,
	"required": []string{"title", "summary", "essay", "tags", "significance", "significance_rationale", "quiet_day", "story_refs"},
	"properties": map[string]any{
		"title":                  map[string]any{"type": "string"},
		"summary":                map[string]any{"type": "string"},
		"essay":                  map[string]any{"type": "string"},
		"tags":                   map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
		"significance":           map[string]any{"type": "integer"},
		"significance_rationale": map[string]any{"type": "string"},
		"quiet_day":              map[string]any{"type": "boolean"},
		"story_refs":             map[string]any{"type": "array", "items": map[string]any{"type": "integer"}},
	},
}

// Result is a completed write with its accounting.
type Result struct {
	Output    Output
	Model     string // model that actually served the request
	RequestID string
	Usage     llm.Usage
}

// RefusalError means the model declined (after any server-side fallback).
type RefusalError struct{ Category string }

func (e *RefusalError) Error() string { return "writer refused: " + e.Category }

// Live writes synchronously via streaming, with the server-side refusal fallback enabled.
func Live(ctx context.Context, c *llm.Client, model, material, feedback string) (Result, error) {
	user := material
	if feedback != "" {
		user += "\n\n<revision_request>Your previous draft was rejected for these reasons: " + feedback + ". Write a new version that fixes them.</revision_request>"
	}
	params := anthropic.BetaMessageNewParams{
		Model:     model,
		MaxTokens: MaxTokens,
		System:    []anthropic.BetaTextBlockParam{{Text: prompts.Charter, CacheControl: anthropic.NewBetaCacheControlEphemeralParam()}},
		OutputConfig: anthropic.BetaOutputConfigParam{
			Effort: anthropic.BetaOutputConfigEffortHigh,
			Format: anthropic.BetaJSONOutputFormatParam{Schema: Schema},
		},
		Fallbacks: anthropic.BetaFallbacksParamOfDefault(),
		Betas:     []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01},
		Messages:  []anthropic.BetaMessageParam{anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock(user))},
	}
	stream := c.API.Beta.Messages.NewStreaming(ctx, params)
	msg := anthropic.BetaMessage{}
	for stream.Next() {
		if err := msg.Accumulate(stream.Current()); err != nil {
			return Result{}, fmt.Errorf("accumulate: %w", err)
		}
	}
	if err := stream.Err(); err != nil {
		return Result{}, fmt.Errorf("writer stream: %w", err)
	}
	res := Result{
		Model: string(msg.Model), RequestID: msg.ID,
		Usage: llm.Usage{Input: msg.Usage.InputTokens, CacheWrite: msg.Usage.CacheCreationInputTokens, CacheRead: msg.Usage.CacheReadInputTokens, Output: msg.Usage.OutputTokens},
	}
	if res.Model == "" {
		res.Model = model
	}
	if msg.StopReason == anthropic.BetaStopReasonRefusal {
		return res, &RefusalError{Category: string(msg.StopDetails.Category)}
	}
	if msg.StopReason == anthropic.BetaStopReasonMaxTokens {
		return res, fmt.Errorf("writer hit max_tokens")
	}
	var text string
	var kinds []string
	for _, blk := range msg.Content {
		kinds = append(kinds, blk.Type)
		if t, ok := blk.AsAny().(anthropic.BetaTextBlock); ok {
			text += t.Text
		}
	}
	out, err := ParseOutput(text)
	if err != nil {
		err = fmt.Errorf("%w: %w (stop=%s model=%s blocks=%v text_len=%d head=%q)", ErrBadOutput, err, msg.StopReason, msg.Model, kinds, len(text), head(text, 160))
	}
	res.Output = out
	return res, err
}

func head(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}

// BatchParams returns the Message Batch request for backfill (no fallbacks in batch; refusals retry live).
func BatchParams(model, material string) anthropic.MessageBatchNewParamsRequestParams {
	return anthropic.MessageBatchNewParamsRequestParams{
		Model:     model,
		MaxTokens: MaxTokens,
		System:    []anthropic.TextBlockParam{{Text: prompts.Charter, CacheControl: anthropic.NewCacheControlEphemeralParam()}},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortHigh,
			Format: anthropic.JSONOutputFormatParam{Schema: Schema},
		},
		Messages: []anthropic.MessageParam{anthropic.NewUserMessage(anthropic.NewTextBlock(material))},
	}
}

// FromBatchMessage extracts an Output from a batch result message.
func FromBatchMessage(msg anthropic.Message) (Output, error) {
	if msg.StopReason == anthropic.StopReasonRefusal {
		return Output{}, &RefusalError{Category: string(msg.StopDetails.Category)}
	}
	if msg.StopReason == anthropic.StopReasonMaxTokens {
		return Output{}, fmt.Errorf("writer hit max_tokens")
	}
	var text string
	for _, blk := range msg.Content {
		if t, ok := blk.AsAny().(anthropic.TextBlock); ok {
			text += t.Text
		}
	}
	return ParseOutput(text)
}

// ParseOutput decodes the JSON answer.
// ErrBadOutput marks a response that is not a usable essay object (empty, null, or malformed JSON); callers retry it.
var ErrBadOutput = errors.New("writer output unusable")

func ParseOutput(text string) (Output, error) {
	var o Output
	if err := json.Unmarshal([]byte(strings.TrimSpace(text)), &o); err != nil {
		return o, fmt.Errorf("writer json: %w", err)
	}
	if strings.TrimSpace(o.Essay) == "" {
		return o, errors.New("no essay in output")
	}
	o.Title = strings.TrimSpace(o.Title)
	o.Summary = strings.TrimSpace(o.Summary)
	o.Essay = strings.TrimSpace(o.Essay)
	for i, t := range o.Tags {
		o.Tags[i] = strings.ToLower(strings.TrimSpace(t))
	}
	return o, nil
}

var (
	reURL     = regexp.MustCompile(`https?://|www\.`)
	reHeading = regexp.MustCompile(`(?m)^\s*#`)
	reList    = regexp.MustCompile(`(?m)^\s*([-*•]|\d+[.)])\s+`)
	// Sources must never be named in the essay (owner decision 4).
	reSources = regexp.MustCompile(`(?i)\b(wikipedia|gdelt|hacker news|reuters|associated press|ap news|bbc|the guardian|new york times|washington post|wall street journal|financial times|bloomberg|al jazeera|cnn|fox news|npr|agence france-presse|afp)\b`)
)

// Validate returns a list of problems (empty means valid).
func Validate(o Output, allowedRefs map[int64]bool) []string {
	var p []string
	wc := textutil.WordCount(o.Essay)
	if wc < 420 || wc > 850 {
		p = append(p, fmt.Sprintf("essay must be 500–700 words, got %d", wc))
	}
	if o.Title == "" || textutil.WordCount(o.Title) > 12 {
		p = append(p, "title must be 2–9 words")
	}
	if o.Summary == "" || textutil.WordCount(o.Summary) > 45 {
		p = append(p, "summary must be one sentence of at most 30 words")
	}
	if len(o.Tags) < 3 || len(o.Tags) > 7 {
		p = append(p, fmt.Sprintf("need 3–7 tags, got %d", len(o.Tags)))
	}
	if o.Significance < 0 || o.Significance > 100 {
		p = append(p, "significance must be 0–100")
	}
	if reURL.MatchString(o.Essay) {
		p = append(p, "essay must not contain links")
	}
	if reHeading.MatchString(o.Essay) || reList.MatchString(o.Essay) {
		p = append(p, "essay must be prose without headings or lists")
	}
	if m := reSources.FindString(o.Essay + " " + o.Title + " " + o.Summary); m != "" {
		p = append(p, fmt.Sprintf("must not name news outlets or data sources (found %q)", m))
	}
	for _, id := range o.StoryRefs {
		if !allowedRefs[id] {
			p = append(p, fmt.Sprintf("story_refs contains unknown id %d", id))
			break
		}
	}
	return p
}
