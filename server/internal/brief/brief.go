// Package brief asks Claude Haiku for per-story research briefs.
package brief

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"

	"github.com/defaustok/humanhistory/server/internal/dossier"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

// ChunkSize is how many stories go into one request.
const ChunkSize = 8

var categories = []string{"conflict", "politics", "diplomacy", "economy", "business", "science", "technology", "health", "environment", "disaster", "crime_justice", "society", "culture", "sport", "religion", "other"}

// Schema is the structured-output schema.
var Schema = map[string]any{
	"type": "object", "additionalProperties": false, "required": []string{"briefs"},
	"properties": map[string]any{
		"briefs": map[string]any{
			"type": "array",
			"items": map[string]any{
				"type": "object", "additionalProperties": false,
				"required": []string{"story_id", "summary", "key_facts", "category", "significance", "contested"},
				"properties": map[string]any{
					"story_id":     map[string]any{"type": "integer"},
					"summary":      map[string]any{"type": "string"},
					"key_facts":    map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
					"category":     map[string]any{"type": "string", "enum": categories},
					"significance": map[string]any{"type": "integer"},
					"contested":    map[string]any{"type": "string"},
				},
			},
		},
	},
}

// Chunks splits stories into request-sized groups.
func Chunks(stories []store.Story) [][]store.Story {
	var out [][]store.Story
	for i := 0; i < len(stories); i += ChunkSize {
		j := min(i+ChunkSize, len(stories))
		out = append(out, stories[i:j])
	}
	return out
}

// Material renders a chunk of stories for Haiku.
func Material(d time.Time, data store.DayData, chunk []store.Story) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Day: %s (%s)\n\n", d.Format("2006-01-02"), d.Weekday())
	for _, st := range chunk {
		fmt.Fprintf(&b, "<story id=\"%d\" section=%q>\n<label>%s</label>\n", st.ID, st.Section, st.Label)
		if c := dossier.Describe(st.Coverage); c != "" {
			fmt.Fprintf(&b, "<coverage>%s</coverage>\n", c)
		}
		for _, id := range st.EventIDs {
			if e, ok := data.Events[id]; ok {
				fmt.Fprintf(&b, "<event>%s</event>\n", e.Text)
			}
		}
		n := 0
		for _, id := range st.DocumentIDs {
			doc, ok := data.Documents[id]
			if !ok || doc.FetchStatus != "ok" || n >= 3 {
				continue
			}
			kind := "press report"
			words := 400
			if doc.Kind == "wikirev" {
				kind, words = "encyclopedia, as of the end of the day", 500
			}
			fmt.Fprintf(&b, "<document kind=%q title=%q>\n%s\n</document>\n", kind, doc.Title, textutil.TruncateWords(doc.Body, words))
			n++
		}
		b.WriteString("</story>\n\n")
	}
	return b.String()
}

func baseParams(model, material string) anthropic.MessageNewParams {
	return anthropic.MessageNewParams{
		Model:     model,
		MaxTokens: 8000,
		System:    []anthropic.TextBlockParam{{Text: prompts.Brief}},
		Thinking:  anthropic.ThinkingConfigParamUnion{OfDisabled: &anthropic.ThinkingConfigDisabledParam{}},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortLow,
			Format: anthropic.JSONOutputFormatParam{Schema: Schema},
		},
		Messages: []anthropic.MessageParam{anthropic.NewUserMessage(anthropic.NewTextBlock(material))},
	}
}

// BatchParams returns the request params for a Message Batch entry.
func BatchParams(model, material string) anthropic.MessageBatchNewParamsRequestParams {
	p := baseParams(model, material)
	return anthropic.MessageBatchNewParamsRequestParams{
		Model: p.Model, MaxTokens: p.MaxTokens, System: p.System, Thinking: p.Thinking,
		OutputConfig: p.OutputConfig, Messages: p.Messages,
	}
}

// Parse extracts briefs from a response.
func Parse(msg *anthropic.Message) (map[int64]store.Brief, error) {
	if msg.StopReason == anthropic.StopReasonRefusal {
		return nil, fmt.Errorf("brief refused (%s)", msg.StopDetails.Category)
	}
	var text string
	for _, blk := range msg.Content {
		if t, ok := blk.AsAny().(anthropic.TextBlock); ok {
			text += t.Text
		}
	}
	var out struct {
		Briefs []struct {
			StoryID int64 `json:"story_id"`
			store.Brief
		} `json:"briefs"`
	}
	if err := json.Unmarshal([]byte(text), &out); err != nil {
		return nil, fmt.Errorf("brief json: %w", err)
	}
	m := map[int64]store.Brief{}
	for _, b := range out.Briefs {
		b.Significance = max(0, min(10, b.Significance))
		m[b.StoryID] = b.Brief
	}
	return m, nil
}

// Run produces briefs synchronously (live days).
func Run(ctx context.Context, c *llm.Client, model string, d time.Time, data store.DayData) (map[int64]store.Brief, error) {
	all := map[int64]store.Brief{}
	for _, chunk := range Chunks(data.Stories) {
		msg, err := c.API.Messages.New(ctx, baseParams(model, Material(d, data, chunk)))
		if err != nil {
			return nil, fmt.Errorf("brief call: %w", err)
		}
		dd := d
		c.Record(ctx, &dd, "brief", model, false, msg.ID, Usage(msg.Usage))
		got, err := Parse(msg)
		if err != nil {
			return nil, err
		}
		for k, v := range got {
			all[k] = v
		}
	}
	return all, nil
}

// Usage converts SDK usage.
func Usage(u anthropic.Usage) llm.Usage {
	return llm.Usage{Input: u.InputTokens, CacheWrite: u.CacheCreationInputTokens, CacheRead: u.CacheReadInputTokens, Output: u.OutputTokens}
}
