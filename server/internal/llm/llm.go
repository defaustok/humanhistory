// Package llm wraps the Anthropic client with pricing, a cost ledger and the monthly budget governor.
package llm

import (
	"context"
	"log/slog"
	"math"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"github.com/defaustok/humanhistory/server/internal/day"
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
type Usage struct{ Input, CacheWrite, CacheRead, Output, WebSearches int64 }

// WebSearchPrice is the per-search charge of the server-side web_search tool ($10 per 1,000).
const WebSearchPrice = 0.01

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
	c += float64(u.WebSearches) * WebSearchPrice
	return math.Round(c*1e6) / 1e6
}

// MaxPrice returns the higher-priced of two models (fallbacks may serve a different model).
func MaxPrice(a, b string) string {
	pa, pb := Prices[a], Prices[b]
	if pb.Out > pa.Out {
		return b
	}
	return a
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
		API:   anthropic.NewClient(option.WithAPIKey(apiKey), option.WithMaxRetries(3), option.WithRequestTimeout(15*time.Minute)),
		Store: st, Log: log,
	}
}

// Record prices and stores one call, returning its cost.
func (c *Client) Record(ctx context.Context, d *time.Time, stage, model string, batch bool, requestID string, u Usage) float64 {
	cost := Cost(model, u, batch)
	if err := c.Store.RecordCall(ctx, store.LLMCall{
		Day: d, Stage: stage, Model: model, Batch: batch, RequestID: requestID,
		InputTokens: u.Input, CacheWriteTokens: u.CacheWrite, CacheReadTokens: u.CacheRead, OutputTokens: u.Output, CostUSD: cost,
	}); err != nil {
		c.Log.Error("ledger write failed", "err", err, "stage", stage, "cost", cost)
	}
	return cost
}

// Governor enforces the monthly AI budget. Live days are reserved first; backfill gets the rest.
type Governor struct {
	Store         *store.Store
	MonthlyCap    float64
	ReservePerDay float64
}

// BudgetStatus is a snapshot of this month's budget.
type BudgetStatus struct {
	Cap, Spent, InFlight, LiveReserve, BackfillAvailable float64
}

// Status computes the current month's budget position.
func (g *Governor) Status(ctx context.Context, now time.Time) (BudgetStatus, error) {
	spent, err := g.Store.SpendSince(ctx, day.MonthStart(now))
	if err != nil {
		return BudgetStatus{}, err
	}
	inflight, err := g.Store.InFlightEstimate(ctx)
	if err != nil {
		return BudgetStatus{}, err
	}
	reserve := g.ReservePerDay * float64(day.DaysLeftInMonth(now))
	avail := g.MonthlyCap*0.95 - spent - inflight - reserve
	if avail < 0 {
		avail = 0
	}
	return BudgetStatus{Cap: g.MonthlyCap, Spent: spent, InFlight: inflight, LiveReserve: reserve, BackfillAvailable: avail}, nil
}
