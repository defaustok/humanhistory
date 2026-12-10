// Package llm wraps the Anthropic client with pricing, a cost ledger and the monthly budget governor.
package llm

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"github.com/defaustok/humanhistory/server/internal/store"
)

// Pricing is USD per million tokens.
type Pricing struct{ In, Out, CacheWrite, CacheRead float64 }

// Prices for the Claude API (Dec 2026). Batch requests are billed at 50%.
var Prices = map[string]Pricing{
	"claude-opus-5-5":   {In: 4, Out: 20, CacheWrite: 5, CacheRead: 0.20},
	"claude-fable-5-2":  {In: 8, Out: 40, CacheWrite: 10, CacheRead: 0.20},
	"claude-sonnet-5-5": {In: 2, Out: 10, CacheWrite: 2.5, CacheRead: 0.10},
	"claude-haiku-5-5":  {In: 0.10, Out: 0.50, CacheWrite: 0.125, CacheRead: 0.01},
}

// Usage is the token usage of one response.
type Usage struct{ Input, CacheWrite, CacheRead, Output int64 }

// Cost prices usage for a model. Unknown models are priced as Fable (conservative).
func Cost(model string, u Usage, batch bool) float64 {
	p, ok := Prices[model]
	if !ok {
		p = Prices["claude-fable-5-2"]
	}
	c := (float64(u.Input)*p.In + float64(u.Output)*p.Out + float64(u.CacheWrite)*p.CacheWrite + float64(u.CacheRead)*p.CacheRead) / 1e6
	if batch {
		c *= 0.5
	}
	return math.Round(c*1e6) / 1e6
}

// ErrRefused is returned when the model declines a request (stop_reason "refusal").
var ErrRefused = errors.New("model refused the request")

// ErrTruncated is returned when the response hit max_tokens before the JSON was complete.
var ErrTruncated = errors.New("model response truncated at max_tokens")

// Call describes one structured-output request.
type Call struct {
	Stage     string         // ledger stage: analyze | curate | memo | interest
	Model     string         // model ID
	System    string         // system prompt
	User      string         // user message
	Schema    map[string]any // JSON schema for output_config.format
	MaxTokens int64
	UserID    string // ledger attribution; "" for shared work
}

// JSONCaller is what the AI stages need: one structured call decoded into out.
type JSONCaller interface {
	JSON(ctx context.Context, call Call, out any) error
}

// Client is the shared Anthropic client plus the ledger.
type Client struct {
	API   anthropic.Client
	Store *store.Store
	Log   *slog.Logger
}

// New builds a client. The SDK retries 429/5xx itself.
func New(apiKey string, st *store.Store, log *slog.Logger) *Client {
	return &Client{
		API:   anthropic.NewClient(option.WithAPIKey(apiKey), option.WithMaxRetries(3), option.WithRequestTimeout(3*time.Minute)),
		Store: st, Log: log,
	}
}

// Record prices and stores one call, returning its cost. userID may be "" for shared work.
func (c *Client) Record(ctx context.Context, userID, stage, model string, batch bool, requestID string, u Usage) float64 {
	cost := Cost(model, u, batch)
	if err := c.Store.RecordCall(ctx, store.LLMCall{
		UserID: userID, Stage: stage, Model: model, Batch: batch, RequestID: requestID,
		InputTokens: u.Input, CacheWriteTokens: u.CacheWrite, CacheReadTokens: u.CacheRead, OutputTokens: u.Output, CostUSD: cost,
	}); err != nil {
		c.Log.Error("ledger write failed", "err", err, "stage", stage, "cost", cost)
	}
	return cost
}

// JSON sends one structured-output request (thinking off, low effort), records its cost and decodes the reply into out.
func (c *Client) JSON(ctx context.Context, call Call, out any) error {
	maxTokens := call.MaxTokens
	if maxTokens == 0 {
		maxTokens = 8000
	}
	msg, err := c.API.Messages.New(ctx, anthropic.MessageNewParams{
		Model:     call.Model,
		MaxTokens: maxTokens,
		System:    []anthropic.TextBlockParam{{Text: call.System}},
		Thinking:  anthropic.ThinkingConfigParamUnion{OfDisabled: &anthropic.ThinkingConfigDisabledParam{}},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortLow,
			Format: anthropic.JSONOutputFormatParam{Schema: call.Schema},
		},
		Messages: []anthropic.MessageParam{anthropic.NewUserMessage(anthropic.NewTextBlock(call.User))},
	})
	if err != nil {
		return fmt.Errorf("%s call: %w", call.Stage, err)
	}
	cost := c.Record(ctx, call.UserID, call.Stage, call.Model, false, msg.ID, Usage{
		Input: msg.Usage.InputTokens, CacheWrite: msg.Usage.CacheCreationInputTokens,
		CacheRead: msg.Usage.CacheReadInputTokens, Output: msg.Usage.OutputTokens,
	})
	c.Log.Info("llm call", "stage", call.Stage, "model", call.Model, "in", msg.Usage.InputTokens, "out", msg.Usage.OutputTokens, "cost_usd", cost)
	switch msg.StopReason {
	case anthropic.StopReasonRefusal:
		return fmt.Errorf("%s: %w (%s)", call.Stage, ErrRefused, msg.StopDetails.Category)
	case anthropic.StopReasonMaxTokens:
		return fmt.Errorf("%s: %w", call.Stage, ErrTruncated)
	}
	var text strings.Builder
	for _, blk := range msg.Content {
		if t, ok := blk.AsAny().(anthropic.TextBlock); ok {
			text.WriteString(t.Text)
		}
	}
	if err := json.Unmarshal([]byte(text.String()), out); err != nil {
		return fmt.Errorf("%s json: %w", call.Stage, err)
	}
	return nil
}

// Governor enforces the monthly AI budget.
type Governor struct {
	Store      *store.Store
	MonthlyCap float64
}

// BudgetStatus is a snapshot of this month's budget.
type BudgetStatus struct{ Cap, Spent float64 }

// MonthStart returns the first instant of t's month (UTC).
func MonthStart(t time.Time) time.Time {
	t = t.UTC()
	return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
}

// DayStart returns the first instant of t's day (UTC).
func DayStart(t time.Time) time.Time {
	t = t.UTC()
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// Status computes the current month's budget position.
func (g *Governor) Status(ctx context.Context, now time.Time) (BudgetStatus, error) {
	spent, err := g.Store.SpendSince(ctx, MonthStart(now))
	if err != nil {
		return BudgetStatus{}, err
	}
	return BudgetStatus{Cap: g.MonthlyCap, Spent: spent}, nil
}

// Allow reports whether this month's spend is still under the cap.
func (g *Governor) Allow(ctx context.Context) (bool, error) {
	st, err := g.Status(ctx, time.Now())
	if err != nil {
		return false, err
	}
	return st.Cap <= 0 || st.Spent < st.Cap, nil
}
