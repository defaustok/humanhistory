// Package profile owns users' profiles, interests and memos (the onboarding state).
package profile

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/store"
)

// MaxInterests is the per-user interest limit.
const MaxInterests = 20

// ErrLimit is returned when a user already has MaxInterests interests.
var ErrLimit = errors.New("interest limit reached")

// User is an account row (better-auth's users table).
type User struct {
	ID    string
	Email string
	Name  string
}

// Profile is the onboarding and personalization state of a user.
type Profile struct {
	UserID        string
	Language      string
	Country       string
	Style         string
	OnboardedAt   *time.Time
	Memo          string
	MemoUpdatedAt *time.Time
	LastActiveAt  *time.Time
	RefreshedAt   *time.Time
}

// Onboarded reports whether the user finished onboarding.
func (p *Profile) Onboarded() bool { return p != nil && p.OnboardedAt != nil }

// Interest is a topic from the catalog or the user's own free-text interest.
type Interest struct {
	ID          int64
	UserID      string
	Kind        string // topic | custom
	TopicKey    string // "" for custom
	Label       string
	Keywords    []string
	ConceptURIs []string
	Position    int
	CreatedAt   time.Time
}

// Repo runs profile queries.
type Repo struct {
	Pool *pgxpool.Pool
}

// User loads an account.
func (r *Repo) User(ctx context.Context, id string) (User, error) {
	var u User
	err := r.Pool.QueryRow(ctx, `SELECT id::text, email, name FROM users WHERE id = $1`, id).Scan(&u.ID, &u.Email, &u.Name)
	return u, store.NoRows(err)
}

// UserByEmail loads an account by e-mail (case-insensitive).
func (r *Repo) UserByEmail(ctx context.Context, email string) (User, error) {
	var u User
	err := r.Pool.QueryRow(ctx, `SELECT id::text, email, name FROM users WHERE lower(email) = lower($1)`, strings.TrimSpace(email)).
		Scan(&u.ID, &u.Email, &u.Name)
	return u, store.NoRows(err)
}

const profileCols = `user_id::text, language, country, style, onboarded_at, memo, memo_updated_at, last_active_at, refreshed_at`

func scanProfile(row pgx.Row) (*Profile, error) {
	var p Profile
	err := row.Scan(&p.UserID, &p.Language, &p.Country, &p.Style, &p.OnboardedAt, &p.Memo, &p.MemoUpdatedAt, &p.LastActiveAt, &p.RefreshedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("scan profile: %w", err)
	}
	return &p, nil
}

// Get loads a profile; it returns (nil, nil) when the user has none yet.
func (r *Repo) Get(ctx context.Context, userID string) (*Profile, error) {
	return scanProfile(r.Pool.QueryRow(ctx, `SELECT `+profileCols+` FROM profiles WHERE user_id = $1`, userID))
}

// Update is a partial profile update; nil fields are left alone. Values must already be validated.
type Update struct {
	Language  *string
	Country   *string
	Style     *string
	Onboarded *bool
}

// Apply creates the profile if needed and applies the fields that are set.
func (r *Repo) Apply(ctx context.Context, userID string, u Update) (*Profile, error) {
	return scanProfile(r.Pool.QueryRow(ctx, `
		INSERT INTO profiles AS p (user_id, language, country, style, onboarded_at, last_active_at)
		VALUES ($1, coalesce($2,'en'), coalesce($3,''), coalesce($4,'brief'), CASE WHEN $5::bool THEN now() END, now())
		ON CONFLICT (user_id) DO UPDATE SET
		  language = coalesce($2, p.language),
		  country = coalesce($3, p.country),
		  style = coalesce($4, p.style),
		  onboarded_at = CASE WHEN $5::bool IS NULL THEN p.onboarded_at
		                      WHEN $5::bool THEN coalesce(p.onboarded_at, now())
		                      ELSE NULL END,
		  updated_at = now()
		RETURNING `+profileCols, userID, u.Language, u.Country, u.Style, u.Onboarded))
}

// Touch records activity at most once per 5 minutes.
func (r *Repo) Touch(ctx context.Context, userID string) error {
	_, err := r.Pool.Exec(ctx, `UPDATE profiles SET last_active_at = now()
		WHERE user_id = $1 AND (last_active_at IS NULL OR last_active_at < now() - interval '5 minutes')`, userID)
	return err
}

// SetRefreshed records when the user's feed was last curated.
func (r *Repo) SetRefreshed(ctx context.Context, userID string, t time.Time) error {
	_, err := r.Pool.Exec(ctx, `UPDATE profiles SET refreshed_at = $2 WHERE user_id = $1`, userID, t)
	return err
}

// ResetRefreshed forgets the last refresh time, so the next open or refresh considers every candidate
// (used after interest or profile changes).
func (r *Repo) ResetRefreshed(ctx context.Context, userID string) error {
	_, err := r.Pool.Exec(ctx, `UPDATE profiles SET refreshed_at = NULL WHERE user_id = $1`, userID)
	return err
}

// SetMemo stores a memo. A user's own edit is also logged as a memo_edit event so distillation keeps it.
func (r *Repo) SetMemo(ctx context.Context, userID, memo string, byUser bool) error {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tag, err := tx.Exec(ctx, `UPDATE profiles SET memo = $2, memo_updated_at = now(), updated_at = now() WHERE user_id = $1`, userID, memo)
	if err != nil {
		return fmt.Errorf("set memo: %w", err)
	}
	if tag.RowsAffected() == 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO profiles (user_id, memo, memo_updated_at) VALUES ($1, $2, now())`, userID, memo); err != nil {
			return fmt.Errorf("insert profile with memo: %w", err)
		}
	}
	if byUser {
		if _, err := tx.Exec(ctx, `INSERT INTO feedback_events (user_id, kind, text) VALUES ($1, 'memo_edit', $2)`, userID, memo); err != nil {
			return fmt.Errorf("log memo edit: %w", err)
		}
	}
	return tx.Commit(ctx)
}

// ResetMemo clears the memo and every learned affinity.
func (r *Repo) ResetMemo(ctx context.Context, userID string) error {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `UPDATE profiles SET memo = '', memo_updated_at = NULL, updated_at = now() WHERE user_id = $1`, userID); err != nil {
		return fmt.Errorf("reset memo: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM affinities WHERE user_id = $1`, userID); err != nil {
		return fmt.Errorf("reset affinities: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO feedback_events (user_id, kind) VALUES ($1, 'memo_reset')`, userID); err != nil {
		return fmt.Errorf("log memo reset: %w", err)
	}
	return tx.Commit(ctx)
}

// DeleteUser removes the account; every user-owned row cascades.
func (r *Repo) DeleteUser(ctx context.Context, userID string) error {
	tag, err := r.Pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, userID)
	if err != nil {
		return fmt.Errorf("delete user: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return store.ErrNotFound
	}
	return nil
}

// ---------- interests ----------

const interestCols = `id, user_id::text, kind, coalesce(topic_key,''), label, keywords, concept_uris, position, created_at`

func scanInterest(row pgx.Row) (Interest, error) {
	var in Interest
	err := row.Scan(&in.ID, &in.UserID, &in.Kind, &in.TopicKey, &in.Label, &in.Keywords, &in.ConceptURIs, &in.Position, &in.CreatedAt)
	return in, store.NoRows(err)
}

// Interests lists a user's interests by position.
func (r *Repo) Interests(ctx context.Context, userID string) ([]Interest, error) {
	rows, err := r.Pool.Query(ctx, `SELECT `+interestCols+` FROM interests WHERE user_id = $1 ORDER BY position, id`, userID)
	if err != nil {
		return nil, fmt.Errorf("list interests: %w", err)
	}
	defer rows.Close()
	var out []Interest
	for rows.Next() {
		in, err := scanInterest(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, in)
	}
	return out, rows.Err()
}

// Interest loads one interest by ID.
func (r *Repo) Interest(ctx context.Context, id int64) (Interest, error) {
	return scanInterest(r.Pool.QueryRow(ctx, `SELECT `+interestCols+` FROM interests WHERE id = $1`, id))
}

// AddInterest adds a topic or custom interest. A duplicate returns the existing interest with created=false.
func (r *Repo) AddInterest(ctx context.Context, userID, kind, topicKey, label string) (Interest, bool, error) {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return Interest{}, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize adds per user so the limit and the duplicate check hold under concurrency.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('interests:' || $1))`, userID); err != nil {
		return Interest{}, false, err
	}
	var existing Interest
	if kind == "topic" {
		existing, err = scanInterest(tx.QueryRow(ctx, `SELECT `+interestCols+` FROM interests WHERE user_id = $1 AND kind = 'topic' AND topic_key = $2`, userID, topicKey))
	} else {
		existing, err = scanInterest(tx.QueryRow(ctx, `SELECT `+interestCols+` FROM interests WHERE user_id = $1 AND kind = 'custom' AND lower(label) = lower($2)`, userID, label))
	}
	if err == nil {
		return existing, false, nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return Interest{}, false, err
	}
	var n, next int
	if err := tx.QueryRow(ctx, `SELECT count(*), coalesce(max(position)+1, 0) FROM interests WHERE user_id = $1`, userID).Scan(&n, &next); err != nil {
		return Interest{}, false, err
	}
	if n >= MaxInterests {
		return Interest{}, false, ErrLimit
	}
	in, err := scanInterest(tx.QueryRow(ctx, `
		INSERT INTO interests (user_id, kind, topic_key, label, position) VALUES ($1, $2, nullif($3,''), $4, $5)
		RETURNING `+interestCols, userID, kind, topicKey, label, next))
	if err != nil {
		return Interest{}, false, fmt.Errorf("insert interest: %w", err)
	}
	return in, true, tx.Commit(ctx)
}

// DeleteInterest removes one of the user's interests.
func (r *Repo) DeleteInterest(ctx context.Context, userID string, id int64) error {
	tag, err := r.Pool.Exec(ctx, `DELETE FROM interests WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return fmt.Errorf("delete interest: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return store.ErrNotFound
	}
	return nil
}

// ReorderInterests puts the listed IDs first in that order; unlisted interests keep their relative order after them.
// It returns ErrNotFound when an ID is not one of the user's interests.
func (r *Repo) ReorderInterests(ctx context.Context, userID string, ids []int64) error {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	rows, err := tx.Query(ctx, `SELECT id FROM interests WHERE user_id = $1 ORDER BY position, id FOR UPDATE`, userID)
	if err != nil {
		return err
	}
	var current []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		current = append(current, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	order, ok := MergeOrder(current, ids)
	if !ok {
		return store.ErrNotFound
	}
	if _, err := tx.Exec(ctx, `
		UPDATE interests i SET position = o.ord - 1
		FROM unnest($2::bigint[]) WITH ORDINALITY AS o(id, ord)
		WHERE i.id = o.id AND i.user_id = $1`, userID, order); err != nil {
		return fmt.Errorf("reorder interests: %w", err)
	}
	return tx.Commit(ctx)
}

// MergeOrder returns wanted (deduplicated) followed by the rest of current in its order.
// ok is false when wanted contains an ID that is not in current.
func MergeOrder(current, wanted []int64) ([]int64, bool) {
	have := make(map[int64]bool, len(current))
	for _, id := range current {
		have[id] = true
	}
	seen := map[int64]bool{}
	out := make([]int64, 0, len(current))
	for _, id := range wanted {
		if !have[id] {
			return nil, false
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	for _, id := range current {
		if !seen[id] {
			out = append(out, id)
		}
	}
	return out, true
}

// SetInterestTerms stores the resolved search keywords and concept URIs of a custom interest.
func (r *Repo) SetInterestTerms(ctx context.Context, id int64, keywords, conceptURIs []string) error {
	if keywords == nil {
		keywords = []string{}
	}
	if conceptURIs == nil {
		conceptURIs = []string{}
	}
	_, err := r.Pool.Exec(ctx, `UPDATE interests SET keywords = $2, concept_uris = $3 WHERE id = $1`, id, keywords, conceptURIs)
	return err
}

// ---------- aggregates over active users (ingestion, schedulers) ----------

// ActiveUsers returns onboarded users active since t.
func (r *Repo) ActiveUsers(ctx context.Context, since time.Time) ([]string, error) {
	return strings1(r.Pool.Query(ctx, `SELECT user_id::text FROM profiles
		WHERE onboarded_at IS NOT NULL AND last_active_at >= $1 ORDER BY last_active_at DESC`, since))
}

// ActiveLanguages returns the content languages of active users, most common first.
func (r *Repo) ActiveLanguages(ctx context.Context, since time.Time) ([]string, error) {
	return strings1(r.Pool.Query(ctx, `SELECT language FROM profiles
		WHERE onboarded_at IS NOT NULL AND last_active_at >= $1 GROUP BY language ORDER BY count(*) DESC, language`, since))
}

// ActiveCountries returns the home countries of active users, most common first.
func (r *Repo) ActiveCountries(ctx context.Context, since time.Time) ([]string, error) {
	return strings1(r.Pool.Query(ctx, `SELECT country FROM profiles
		WHERE onboarded_at IS NOT NULL AND last_active_at >= $1 AND country <> '' GROUP BY country ORDER BY count(*) DESC, country`, since))
}

// ActiveKeywordSets returns the distinct resolved keyword sets of active users' custom interests, most shared first.
func (r *Repo) ActiveKeywordSets(ctx context.Context, since time.Time) ([][]string, error) {
	rows, err := r.Pool.Query(ctx, `
		SELECT i.keywords FROM interests i JOIN profiles p ON p.user_id = i.user_id
		WHERE i.kind = 'custom' AND cardinality(i.keywords) > 0 AND p.onboarded_at IS NOT NULL AND p.last_active_at >= $1
		GROUP BY i.keywords ORDER BY count(*) DESC`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out [][]string
	for rows.Next() {
		var kw []string
		if err := rows.Scan(&kw); err != nil {
			return nil, err
		}
		out = append(out, kw)
	}
	return out, rows.Err()
}

func strings1(rows pgx.Rows, err error) ([]string, error) {
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}
