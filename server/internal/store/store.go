// Package store is the Postgres persistence layer (pgx, hand-written queries).
package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/riverqueue/river/rivermigrate"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// ErrNotFound is returned when a row does not exist.
var ErrNotFound = errors.New("not found")

// Store wraps a pgx pool.
type Store struct {
	Pool *pgxpool.Pool
}

// Open connects to Postgres.
func Open(ctx context.Context, url string) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 10
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return &Store{Pool: pool}, nil
}

// Close releases the pool.
func (s *Store) Close() { s.Pool.Close() }

// Migrate applies app migrations (goose, with a Postgres advisory lock) and River's migrations.
func (s *Store) Migrate(ctx context.Context) error {
	db := stdlib.OpenDBFromPool(s.Pool)
	defer func() { _ = db.Close() }()
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	sub, err := fsSub()
	if err != nil {
		return err
	}
	p, err := goose.NewProvider(goose.DialectPostgres, db, sub, goose.WithSessionLocker(locker))
	if err != nil {
		return err
	}
	if _, err := p.Up(ctx); err != nil {
		return fmt.Errorf("app migrations: %w", err)
	}
	m, err := rivermigrate.New(riverpgxv5.New(s.Pool), nil)
	if err != nil {
		return err
	}
	if _, err := m.Migrate(ctx, rivermigrate.DirectionUp, nil); err != nil {
		return fmt.Errorf("river migrations: %w", err)
	}
	return nil
}

var _ = sql.ErrNoRows

// URLHash returns the dedup key for a canonical URL.
func URLHash(u string) []byte {
	h := sha256.Sum256([]byte(u))
	return h[:]
}

// ---------- days ----------

// Day is a row of the days table.
type Day struct {
	Day                   time.Time
	Mode                  string
	Status                string
	LastError             string
	Attempts              int
	Significance          int
	SignificanceRationale string
	QuietDay              bool
	Tags                  []string
	Title                 string
	Summary               string
	Essay                 string
	StoryRefs             []int64
	Dossier               json.RawMessage
	WriterModel           string
	PromptVersion         string
	CostUSD               float64
	PublishedAt           *time.Time
}

const dayCols = `day, mode, status, coalesce(last_error,''), attempts, coalesce(significance,0),
 coalesce(significance_rationale,''), coalesce(quiet_day,false), coalesce(tags,'{}'), coalesce(title,''),
 coalesce(summary,''), coalesce(essay,''), coalesce(story_refs,'{}'), dossier, coalesce(writer_model,''),
 coalesce(prompt_version,''), cost_usd::float8, published_at`

func scanDay(row pgx.Row) (Day, error) {
	var d Day
	err := row.Scan(&d.Day, &d.Mode, &d.Status, &d.LastError, &d.Attempts, &d.Significance,
		&d.SignificanceRationale, &d.QuietDay, &d.Tags, &d.Title, &d.Summary, &d.Essay, &d.StoryRefs,
		&d.Dossier, &d.WriterModel, &d.PromptVersion, &d.CostUSD, &d.PublishedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	d.Day = d.Day.UTC()
	return d, err
}

// EnsureDays inserts pending rows for every day in [from, to] that doesn't exist yet.
func (s *Store) EnsureDays(ctx context.Context, from, to time.Time, mode string) (int64, error) {
	tag, err := s.Pool.Exec(ctx, `
		INSERT INTO days (day, mode)
		SELECT d::date, $3 FROM generate_series($1::date, $2::date, interval '1 day') AS d
		ON CONFLICT (day) DO NOTHING`, from, to, mode)
	return tag.RowsAffected(), err
}

// GetDay loads one day.
func (s *Store) GetDay(ctx context.Context, d time.Time) (Day, error) {
	return scanDay(s.Pool.QueryRow(ctx, `SELECT `+dayCols+` FROM days WHERE day = $1`, d))
}

// UpsertDay makes sure a row exists and sets its mode.
func (s *Store) UpsertDay(ctx context.Context, d time.Time, mode string) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO days (day, mode) VALUES ($1, $2)
		ON CONFLICT (day) DO UPDATE SET mode = EXCLUDED.mode, updated_at = now()`, d, mode)
	return err
}

// SetStatus moves a day to a new status, recording an error message (empty clears it).
func (s *Store) SetStatus(ctx context.Context, d time.Time, status, errMsg string) error {
	_, err := s.Pool.Exec(ctx, `
		UPDATE days SET status = $2, last_error = nullif($3,''), updated_at = now(),
		  attempts = attempts + CASE WHEN $2 = 'failed' THEN 1 ELSE 0 END,
		  collected_at = CASE WHEN $2 = 'collected' THEN now() ELSE collected_at END
		WHERE day = $1`, d, status, errMsg)
	return err
}

// ClaimDays atomically moves up to n days (newest first) from one status to another.
func (s *Store) ClaimDays(ctx context.Context, from, to string, mode string, n int) ([]time.Time, error) {
	rows, err := s.Pool.Query(ctx, `
		UPDATE days SET status = $2, updated_at = now()
		WHERE day IN (
		  SELECT day FROM days WHERE status = $1 AND mode = $3
		  ORDER BY day DESC LIMIT $4 FOR UPDATE SKIP LOCKED)
		RETURNING day`, from, to, mode, n)
	if err != nil {
		return nil, err
	}
	return collectDays(rows)
}

// DaysWithStatus lists days (newest first) in any of the given statuses.
func (s *Store) DaysWithStatus(ctx context.Context, mode string, limit int, statuses ...string) ([]time.Time, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT day FROM days WHERE status = ANY($1) AND mode = $2 ORDER BY day DESC LIMIT $3`,
		statuses, mode, limit)
	if err != nil {
		return nil, err
	}
	return collectDays(rows)
}

// CountByStatus returns counts of days per status.
func (s *Store) CountByStatus(ctx context.Context) (map[string]int, error) {
	rows, err := s.Pool.Query(ctx, `SELECT status, count(*) FROM days GROUP BY status`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var st string
		var n int
		if err := rows.Scan(&st, &n); err != nil {
			return nil, err
		}
		out[st] = n
	}
	return out, rows.Err()
}

func collectDays(rows pgx.Rows) ([]time.Time, error) {
	defer rows.Close()
	var out []time.Time
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			return nil, err
		}
		out = append(out, d.UTC())
	}
	return out, rows.Err()
}

// Essay is the writer's output persisted on a day.
type Essay struct {
	Title                 string
	Summary               string
	Essay                 string
	Tags                  []string
	Significance          int
	SignificanceRationale string
	QuietDay              bool
	StoryRefs             []int64
	WriterModel           string
	PromptVersion         string
}

// SaveEssay stores an essay and sets the final status (published or draft).
func (s *Store) SaveEssay(ctx context.Context, d time.Time, e Essay, status string) error {
	_, err := s.Pool.Exec(ctx, `
		UPDATE days SET title=$2, summary=$3, essay=$4, tags=$5, significance=$6, significance_rationale=$7,
		  quiet_day=$8, story_refs=$9, writer_model=$10, prompt_version=$11, status=$12, last_error=NULL,
		  published_at = CASE WHEN $12 = 'published' THEN now() ELSE published_at END, updated_at=now()
		WHERE day=$1`, d, e.Title, e.Summary, e.Essay, e.Tags, e.Significance, e.SignificanceRationale,
		e.QuietDay, e.StoryRefs, e.WriterModel, e.PromptVersion, status)
	return err
}

// SaveDossier stores the writer's input snapshot and marks the day ready.
func (s *Store) SaveDossier(ctx context.Context, d time.Time, dossier any, tokens int) error {
	b, err := json.Marshal(dossier)
	if err != nil {
		return err
	}
	_, err = s.Pool.Exec(ctx, `UPDATE days SET dossier=$2, dossier_tokens=$3, status='ready', last_error=NULL, updated_at=now() WHERE day=$1`, d, b, tokens)
	return err
}

// ---------- public reads (API) ----------

// PublishedDay returns a published day.
func (s *Store) PublishedDay(ctx context.Context, d time.Time) (Day, error) {
	return scanDay(s.Pool.QueryRow(ctx, `SELECT `+dayCols+` FROM days WHERE day=$1 AND status='published'`, d))
}

// LatestPublishedDay returns the most recent published day.
func (s *Store) LatestPublishedDay(ctx context.Context) (Day, error) {
	return scanDay(s.Pool.QueryRow(ctx, `SELECT `+dayCols+` FROM days WHERE status='published' ORDER BY day DESC LIMIT 1`))
}

// Neighbors returns the previous and next published dates around d.
func (s *Store) Neighbors(ctx context.Context, d time.Time) (prev, next *time.Time, err error) {
	err = s.Pool.QueryRow(ctx, `
		SELECT (SELECT max(day) FROM days WHERE status='published' AND day < $1),
		       (SELECT min(day) FROM days WHERE status='published' AND day > $1)`, d).Scan(&prev, &next)
	return prev, next, err
}

// IndexEntry is one row of the public day index.
type IndexEntry struct {
	Date  time.Time
	Title string
}

// Index lists all published days ascending.
func (s *Store) Index(ctx context.Context) ([]IndexEntry, error) {
	rows, err := s.Pool.Query(ctx, `SELECT day, coalesce(title,'') FROM days WHERE status='published' ORDER BY day`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []IndexEntry
	for rows.Next() {
		var e IndexEntry
		if err := rows.Scan(&e.Date, &e.Title); err != nil {
			return nil, err
		}
		e.Date = e.Date.UTC()
		out = append(out, e)
	}
	return out, rows.Err()
}

// IndexVersion is a cheap fingerprint of the published set (for ETags).
func (s *Store) IndexVersion(ctx context.Context) (string, error) {
	var n int
	var latest *time.Time
	err := s.Pool.QueryRow(ctx, `SELECT count(*), max(updated_at) FROM days WHERE status='published'`).Scan(&n, &latest)
	if err != nil {
		return "", err
	}
	ts := int64(0)
	if latest != nil {
		ts = latest.UnixNano()
	}
	return fmt.Sprintf("%d-%d", n, ts), nil
}

// ---------- settings ----------

// GetSetting returns a setting value or def.
func (s *Store) GetSetting(ctx context.Context, key, def string) string {
	var v string
	if err := s.Pool.QueryRow(ctx, `SELECT value FROM settings WHERE key=$1`, key).Scan(&v); err != nil {
		return def
	}
	return v
}

// SetSetting upserts a setting.
func (s *Store) SetSetting(ctx context.Context, key, value string) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO settings (key, value) VALUES ($1,$2)
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, key, value)
	return err
}
