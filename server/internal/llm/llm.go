// Package llm wraps the Anthropic client with pricing, a cost ledger, the monthly budget governor and the daily
// cap on deep (Opus) work.
package llm

import (
	"cmp"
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

// Prices for the Claude API (Dec 2026). Batch requests are billed at 50%. Opus 5 and 4.8 may serve refusal fallbacks.
var Prices = map[string]Pricing{
	"claude-opus-5-5":   {In: 4, Out: 20, CacheWrite: 5, CacheRead: 0.20},
	"claude-opus-5":     {In: 5, Out: 25, CacheWrite: 6.25, CacheRead: 0.50},
	"claude-opus-4-8":   {In: 5, Out: 25, CacheWrite: 6.25, CacheRead: 0.50},
	"claude-fable-5-2":  {In: 8, Out: 40, CacheWrite: 10, CacheRead: 0.20},
	"claude-sonnet-5-5": {In: 2, Out: 10, CacheWrite: 2.5, CacheRead: 0.10},
	"claude-haiku-5-5":  {In: 0.10, Out: 0.50, CacheWrite: 0.125, CacheRead: 0.01},
}

// cacheMinTokens is the shortest prompt prefix each model caches (prompt caching docs, Dec 2026).
var cacheMinTokens = map[string]int{
	"claude-opus-5-5": 512, "claude-sonnet-5-5": 512, "claude-haiku-5-5": 512, "claude-fable-5-2": 512,
	"claude-opus-5": 512, "claude-opus-4-8": 1024,
}

// Cacheable reports whether a system prompt is long enough for the model to cache. Tokens are estimated at four
// characters each, which undercounts most text, so borderline prompts stay uncached rather than paying a cache
// write for a prefix the API would not store.
func Cacheable(model, system string) bool {
	minTokens, ok := cacheMinTokens[model]
	return ok && len(system)/4 >= minTokens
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
	Stage     string         // ledger stage: analyze | curate | memo | interest | explain | briefing | localize
	Model     string         // model ID
	System    string         // system prompt
	User      string         // user message
	Schema    map[string]any // JSON schema for output_config.format
	MaxTokens int64
	UserID    string // ledger attribution; "" for shared work

	// Thinking turns on adaptive thinking. Without it thinking is disabled, which Opus 5.5 rejects, so Opus calls
	// must set it.
	Thinking bool
	Effort   string        // low | medium | high; "" = low
	Timeout  time.Duration // per-request timeout; 0 = the client default
	// Fallback lets the API re-serve a classifier refusal on a fallback model (Opus, Sonnet and Fable only).
	Fallback bool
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

// JSON sends one structured-output request, records its cost and decodes the reply into out.
func (c *Client) JSON(ctx context.Context, call Call, out any) error {
	var opts []option.RequestOption
	if call.Timeout > 0 {
		opts = append(opts, option.WithRequestTimeout(call.Timeout))
	}
	msg, err := c.API.Beta.Messages.New(ctx, Params(call), opts...)
	if err != nil {
		return fmt.Errorf("%s call: %w", call.Stage, err)
	}
	cost := 0.0
	for _, a := range Attempts(msg) {
		cost += c.Record(ctx, call.UserID, call.Stage, a.Model, false, msg.ID, a.Usage)
	}
	c.Log.Info("llm call", "stage", call.Stage, "model", msg.Model, "in", msg.Usage.InputTokens,
		"cache_write", msg.Usage.CacheCreationInputTokens, "cache_read", msg.Usage.CacheReadInputTokens,
		"out", msg.Usage.OutputTokens, "cost_usd", cost)
	switch msg.StopReason {
	case anthropic.BetaStopReasonRefusal:
		return fmt.Errorf("%s: %w (%s)", call.Stage, ErrRefused, msg.StopDetails.Category)
	case anthropic.BetaStopReasonMaxTokens:
		return fmt.Errorf("%s: %w", call.Stage, ErrTruncated)
	}
	return decodeText(msg.Content, call.Stage, out)
}

// decodeText decodes the JSON answer. Thinking and fallback blocks may come first; only text blocks carry it.
func decodeText(content []anthropic.BetaContentBlockUnion, stage string, out any) error {
	var text strings.Builder
	for _, blk := range content {
		if t, ok := blk.AsAny().(anthropic.BetaTextBlock); ok {
			text.WriteString(t.Text)
		}
	}
	if err := json.Unmarshal([]byte(text.String()), out); err != nil {
		return fmt.Errorf("%s json: %w", stage, err)
	}
	return nil
}

// Params builds the request. It uses the beta endpoint because server-side refusal fallbacks live there.
func Params(call Call) anthropic.BetaMessageNewParams {
	sys := anthropic.BetaTextBlockParam{Text: call.System}
	if Cacheable(call.Model, call.System) {
		sys.CacheControl = anthropic.NewBetaCacheControlEphemeralParam()
	}
	thinking := anthropic.BetaThinkingConfigParamUnion{OfDisabled: &anthropic.BetaThinkingConfigDisabledParam{}}
	if call.Thinking {
		thinking = anthropic.BetaThinkingConfigParamUnion{OfAdaptive: &anthropic.BetaThinkingConfigAdaptiveParam{}}
	}
	p := anthropic.BetaMessageNewParams{
		Model:     call.Model,
		MaxTokens: cmp.Or(call.MaxTokens, 8000),
		System:    []anthropic.BetaTextBlockParam{sys},
		Thinking:  thinking,
		OutputConfig: anthropic.BetaOutputConfigParam{
			Effort: anthropic.BetaOutputConfigEffort(cmp.Or(call.Effort, "low")),
			Format: anthropic.BetaJSONOutputFormatParam{Schema: call.Schema},
		},
		Messages: []anthropic.BetaMessageParam{anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock(call.User))},
	}
	if call.Fallback {
		p.Betas = []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01}
		p.Fallbacks = anthropic.BetaFallbacksParamOfDefault()
	}
	return p
}

// Attempt is the usage of one model attempt within a response.
type Attempt struct {
	Model string
	Usage Usage
}

// Attempts lists what a response bills: every sampling attempt (a refused one and the fallback that served it),
// each at its own model's price. Responses without per-attempt usage bill their top-level usage.
func Attempts(msg *anthropic.BetaMessage) []Attempt {
	var out []Attempt
	for _, it := range msg.Usage.Iterations {
		if it.Type != "message" && it.Type != "fallback_message" {
			continue
		}
		out = append(out, Attempt{Model: cmp.Or(it.Model, msg.Model), Usage: Usage{
			Input: it.InputTokens, CacheWrite: it.CacheCreationInputTokens, CacheRead: it.CacheReadInputTokens, Output: it.OutputTokens,
		}})
	}
	if len(out) == 0 {
		out = append(out, Attempt{Model: msg.Model, Usage: Usage{
			Input: msg.Usage.InputTokens, CacheWrite: msg.Usage.CacheCreationInputTokens,
			CacheRead: msg.Usage.CacheReadInputTokens, Output: msg.Usage.OutputTokens,
		}})
	}
	return out
}

// Allower is a budget check.
type Allower interface {
	Allow(ctx context.Context) (bool, error)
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

// UntilTomorrow is how long deferred work waits: until the next UTC day starts.
func UntilTomorrow(now time.Time) time.Duration {
	return DayStart(now).Add(24 * time.Hour).Sub(now)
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

// DeepStages are the Opus stages that DEEP_DAILY_USD caps.
var DeepStages = []string{"explain", "briefing"}

// ErrDeferred is returned when deep work can't run today: the daily deep budget or the monthly budget is used up.
var ErrDeferred = errors.New("deep budget used up; deferred to the next UTC day")

// DeepBudget caps the deep (Opus) spend per UTC day, on top of the monthly governor.
type DeepBudget struct {
	Store    *store.Store
	DailyCap float64 // ≤ 0 = no daily cap
	Gov      Allower
}

// Allow reports whether a deep call may run now.
func (b *DeepBudget) Allow(ctx context.Context) (bool, error) {
	if b.Gov != nil {
		if ok, err := b.Gov.Allow(ctx); err != nil || !ok {
			return false, err
		}
	}
	if b.DailyCap <= 0 {
		return true, nil
	}
	spent, err := b.Store.StageSpendSince(ctx, DeepStages, DayStart(time.Now()))
	if err != nil {
		return false, fmt.Errorf("deep spend: %w", err)
	}
	return spent < b.DailyCap, nil
}

// Gate returns ErrDeferred when the budget doesn't allow a call; a nil budget allows everything.
func Gate(ctx context.Context, b Allower) error {
	if b == nil {
		return nil
	}
	ok, err := b.Allow(ctx)
	if err != nil {
		return err
	}
	if !ok {
		return ErrDeferred
	}
	return nil
}
