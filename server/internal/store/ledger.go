package store

import (
	"context"
	"time"
)

// LLMCall is one priced API usage record.
type LLMCall struct {
	UserID           string // "" for shared work (analysis)
	Stage            string
	Model            string
	Batch            bool
	RequestID        string
	InputTokens      int64
	CacheWriteTokens int64
	CacheReadTokens  int64
	OutputTokens     int64
	CostUSD          float64
}

// RecordCall stores a priced call.
func (s *Store) RecordCall(ctx context.Context, c LLMCall) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO llm_calls (user_id, stage, model, batch, request_id, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_usd)
		VALUES (nullif($1,'')::uuid,$2,$3,$4,nullif($5,''),$6,$7,$8,$9,$10)`,
		c.UserID, c.Stage, c.Model, c.Batch, c.RequestID, c.InputTokens, c.CacheWriteTokens, c.CacheReadTokens, c.OutputTokens, c.CostUSD)
	return err
}

// SpendSince sums recorded spend since t.
func (s *Store) SpendSince(ctx context.Context, t time.Time) (float64, error) {
	var v float64
	err := s.Pool.QueryRow(ctx, `SELECT coalesce(sum(cost_usd),0)::float8 FROM llm_calls WHERE created_at >= $1`, t).Scan(&v)
	return v, err
}

// StageSpendSince sums the recorded spend of some stages since t.
func (s *Store) StageSpendSince(ctx context.Context, stages []string, t time.Time) (float64, error) {
	var v float64
	err := s.Pool.QueryRow(ctx, `SELECT coalesce(sum(cost_usd),0)::float8 FROM llm_calls WHERE stage = ANY($1) AND created_at >= $2`,
		stages, t).Scan(&v)
	return v, err
}

// UserSpendSince sums one user's recorded spend since t.
func (s *Store) UserSpendSince(ctx context.Context, userID string, t time.Time) (float64, error) {
	var v float64
	err := s.Pool.QueryRow(ctx, `SELECT coalesce(sum(cost_usd),0)::float8 FROM llm_calls WHERE user_id = $1 AND created_at >= $2`, userID, t).Scan(&v)
	return v, err
}
