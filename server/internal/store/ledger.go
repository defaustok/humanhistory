package store

import (
	"context"
	"time"
)

// LLMCall is one priced API usage record.
type LLMCall struct {
	Day              *time.Time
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

// RecordCall stores a priced call and adds its cost to the day.
func (s *Store) RecordCall(ctx context.Context, c LLMCall) error {
	_, err := s.Pool.Exec(ctx, `
		WITH ins AS (
		  INSERT INTO llm_calls (day, stage, model, batch, request_id, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_usd)
		  VALUES ($1,$2,$3,$4,nullif($5,''),$6,$7,$8,$9,$10) RETURNING day, cost_usd)
		UPDATE days SET cost_usd = days.cost_usd + ins.cost_usd FROM ins WHERE days.day = ins.day`,
		c.Day, c.Stage, c.Model, c.Batch, c.RequestID, c.InputTokens, c.CacheWriteTokens, c.CacheReadTokens, c.OutputTokens, c.CostUSD)
	return err
}

// SpendSince sums recorded spend since t.
func (s *Store) SpendSince(ctx context.Context, t time.Time) (float64, error) {
	var v float64
	err := s.Pool.QueryRow(ctx, `SELECT coalesce(sum(cost_usd),0)::float8 FROM llm_calls WHERE created_at >= $1`, t).Scan(&v)
	return v, err
}

// AvgCostPerDay returns the average total cost of recently published days of a mode (0 if none).
func (s *Store) AvgCostPerDay(ctx context.Context, mode string, n int) (float64, error) {
	var v float64
	err := s.Pool.QueryRow(ctx, `SELECT coalesce(avg(cost_usd),0)::float8 FROM (
		SELECT cost_usd FROM days WHERE status='published' AND mode=$1 AND cost_usd > 0 ORDER BY published_at DESC LIMIT $2) t`, mode, n).Scan(&v)
	return v, err
}

// Batch is an in-flight Message Batch.
type Batch struct {
	ID           string
	Kind         string
	Days         []time.Time
	EstCostUSD   float64
	RequestCount int
	CreatedAt    time.Time
}

// InsertBatch records a submitted batch.
func (s *Store) InsertBatch(ctx context.Context, b Batch) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO llm_batches (id, kind, days, est_cost_usd, request_count) VALUES ($1,$2,$3,$4,$5)`,
		b.ID, b.Kind, b.Days, b.EstCostUSD, b.RequestCount)
	return err
}

// InProgressBatches lists batches not yet ingested.
func (s *Store) InProgressBatches(ctx context.Context) ([]Batch, error) {
	rows, err := s.Pool.Query(ctx, `SELECT id, kind, days, est_cost_usd::float8, request_count, created_at FROM llm_batches WHERE status='in_progress' ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Batch
	for rows.Next() {
		var b Batch
		if err := rows.Scan(&b.ID, &b.Kind, &b.Days, &b.EstCostUSD, &b.RequestCount, &b.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// InFlightEstimate sums estimated cost of batches not yet ingested.
func (s *Store) InFlightEstimate(ctx context.Context) (float64, error) {
	var v float64
	err := s.Pool.QueryRow(ctx, `SELECT coalesce(sum(est_cost_usd),0)::float8 FROM llm_batches WHERE status='in_progress'`).Scan(&v)
	return v, err
}

// MarkBatch sets a batch's terminal status.
func (s *Store) MarkBatch(ctx context.Context, id, status string) error {
	_, err := s.Pool.Exec(ctx, `UPDATE llm_batches SET status=$2, ingested_at=now() WHERE id=$1`, id, status)
	return err
}
