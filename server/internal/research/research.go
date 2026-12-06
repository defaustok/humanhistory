// Package research gathers web reporting for a day's top stories with Claude's server-side
// web_search and web_fetch tools. It runs before the writer and produces an internal memo;
// the writer keeps its structured output (which cannot be combined with web citations).
package research

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"

	"github.com/defaustok/humanhistory/server/internal/dossier"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/prompts"
)

// Options bound one research run.
type Options struct {
	Model       string
	MaxSearches int64
	MaxFetches  int64
	MaxStories  int
}

// Source is a page the research step cited or fetched (stored, never shown).
type Source struct {
	URL   string
	Title string
}

// Result is a finished research run with its accounting.
type Result struct {
	Memo      string
	Sources   []Source
	Model     string
	RequestID string
	Usage     llm.Usage
}

// maxContinuations bounds pause_turn resumptions of the server-side tool loop.
const maxContinuations = 4

// Run researches the top stories of ds. cutoff is the latest publication time the model may use.
func Run(ctx context.Context, c *llm.Client, ds dossier.Dossier, cutoff time.Time, o Options) (Result, error) {
	msgs := []anthropic.MessageParam{anthropic.NewUserMessage(anthropic.NewTextBlock(Material(ds, cutoff, o.MaxStories, o.MaxSearches, o.MaxFetches)))}
	params := anthropic.MessageNewParams{
		Model:        o.Model,
		MaxTokens:    16000,
		System:       []anthropic.TextBlockParam{{Text: prompts.Research}},
		Thinking:     anthropic.ThinkingConfigParamUnion{OfAdaptive: &anthropic.ThinkingConfigAdaptiveParam{}},
		OutputConfig: anthropic.OutputConfigParam{Effort: anthropic.OutputConfigEffortMedium},
		Tools: []anthropic.ToolUnionParam{
			// Wikipedia's current articles contain hindsight; the collector already reads the end-of-day revision.
			{OfWebSearchTool20260209: &anthropic.WebSearchTool20260209Param{MaxUses: anthropic.Int(o.MaxSearches), BlockedDomains: []string{"wikipedia.org"}}},
			{OfWebFetchTool20260209: &anthropic.WebFetchTool20260209Param{MaxUses: anthropic.Int(o.MaxFetches), MaxContentTokens: anthropic.Int(8000), BlockedDomains: []string{"wikipedia.org"}}},
		},
	}
	var res Result
	var text strings.Builder
	var kinds []string
	seen := map[string]bool{}
	addSource := func(u, title string) {
		if u != "" && !seen[u] {
			seen[u] = true
			res.Sources = append(res.Sources, Source{URL: u, Title: title})
		}
	}
	for turn := 0; turn <= maxContinuations; turn++ {
		params.Messages = msgs
		stream := c.API.Messages.NewStreaming(ctx, params)
		msg := anthropic.Message{}
		for stream.Next() {
			if err := msg.Accumulate(stream.Current()); err != nil {
				return res, fmt.Errorf("research accumulate: %w", err)
			}
		}
		if err := stream.Err(); err != nil {
			return res, fmt.Errorf("research stream: %w", err)
		}
		if res.RequestID == "" {
			res.RequestID = msg.ID
		}
		res.Model = string(msg.Model)
		res.Usage.Input += msg.Usage.InputTokens
		res.Usage.CacheWrite += msg.Usage.CacheCreationInputTokens
		res.Usage.CacheRead += msg.Usage.CacheReadInputTokens
		res.Usage.Output += msg.Usage.OutputTokens
		res.Usage.WebSearches += msg.Usage.ServerToolUse.WebSearchRequests
		for _, blk := range msg.Content {
			switch b := blk.AsAny().(type) {
			case anthropic.TextBlock:
				text.WriteString(b.Text)
				for _, cit := range b.Citations {
					if loc, ok := cit.AsAny().(anthropic.CitationsWebSearchResultLocation); ok {
						addSource(loc.URL, loc.Title)
					}
				}
			case anthropic.WebFetchToolResultBlock:
				addSource(b.Content.URL, "")
			case anthropic.WebSearchToolResultBlock:
				for _, r := range b.Content.OfWebSearchResultBlockArray {
					addSource(r.URL, r.Title)
				}
			}
			kinds = append(kinds, blk.Type)
		}
		switch msg.StopReason {
		case anthropic.StopReasonPauseTurn:
			// The server-side tool loop hit its iteration limit: send the turn back unchanged to resume.
			msgs = append(msgs, msg.ToParam())
			continue
		case anthropic.StopReasonRefusal:
			return res, fmt.Errorf("research refused")
		case anthropic.StopReasonMaxTokens:
			return res, fmt.Errorf("research hit max_tokens")
		}
		memo := ExtractMemo(text.String())
		if memo == "" {
			return res, fmt.Errorf("research returned no memo (blocks=%v)", kinds)
		}
		res.Memo = memo
		return res, nil
	}
	return res, fmt.Errorf("research still paused after %d continuations", maxContinuations)
}

// Material is the user message: the day, the cutoff, and the top stories.
func Material(ds dossier.Dossier, cutoff time.Time, maxStories int, searches, fetches int64) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Day: %s, %s (UTC).\nPublication cutoff: %s. Use nothing published after it.\nSearch budget: about %d web searches and %d page fetches in total. Plan them: one or two searches per story for the top stories, so the budget covers several stories rather than one.\n\nThe day's main stories, highest rank first:\n\n",
		ds.Weekday, ds.Date, cutoff.UTC().Format("2006-01-02 15:04 UTC"), searches, fetches)
	for i, s := range ds.Stories {
		if i >= maxStories {
			break
		}
		fmt.Fprintf(&b, "[%d] %s", s.ID, s.Label)
		if s.Section != "" {
			fmt.Fprintf(&b, " (%s)", s.Section)
		}
		b.WriteString("\n")
		if s.Summary != "" {
			fmt.Fprintf(&b, "  What is known: %s\n", s.Summary)
		}
		for j, e := range s.Events {
			if j >= 3 {
				break
			}
			fmt.Fprintf(&b, "  - %s\n", e)
		}
	}
	b.WriteString("\nResearch the stories that matter most and return the memo.")
	return b.String()
}

// ExtractMemo returns the text between the last <memo> and its closing tag.
func ExtractMemo(s string) string {
	i := strings.LastIndex(s, "<memo>")
	if i < 0 {
		return ""
	}
	rest := s[i+len("<memo>"):]
	if j := strings.Index(rest, "</memo>"); j >= 0 {
		rest = rest[:j]
	}
	return strings.TrimSpace(rest)
}
