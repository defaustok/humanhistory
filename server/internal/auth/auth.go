// Package auth authenticates API requests by the better-auth session token the Next.js proxy forwards.
package auth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Header carries the raw session token from the `session` table.
const Header = "X-Session-Token"

// TouchEvery throttles last_active_at updates.
const TouchEvery = 5 * time.Minute

// ErrUnauthorized means no active session matches the token.
var ErrUnauthorized = errors.New("unauthorized")

// Identity is the authenticated user of a request.
type Identity struct {
	UserID           string
	Email            string
	SessionCreatedAt time.Time
}

type ctxKey struct{}

// WithIdentity returns a context carrying id.
func WithIdentity(ctx context.Context, id Identity) context.Context {
	return context.WithValue(ctx, ctxKey{}, id)
}

// FromContext returns the request's identity.
func FromContext(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(ctxKey{}).(Identity)
	return id, ok
}

// Lookup resolves a session token.
type Lookup interface {
	Lookup(ctx context.Context, token string) (Identity, error)
}

// PGLookup looks sessions up in Postgres.
type PGLookup struct{ Pool *pgxpool.Pool }

// Lookup implements Lookup with the query from docs/API.md.
func (l PGLookup) Lookup(ctx context.Context, token string) (Identity, error) {
	var id Identity
	err := l.Pool.QueryRow(ctx, `SELECT u.id, u.email, s.created_at FROM session s JOIN users u ON u.id = s.user_id
		WHERE s.token = $1 AND s.expires_at > now() AND u.is_active`, token).Scan(&id.UserID, &id.Email, &id.SessionCreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return id, ErrUnauthorized
	}
	if err != nil {
		return id, fmt.Errorf("session lookup: %w", err)
	}
	return id, nil
}

// Toucher records user activity (profile.Repo.Touch).
type Toucher interface {
	Touch(ctx context.Context, userID string) error
}

// Middleware authenticates requests and records activity at most every TouchEvery per user.
type Middleware struct {
	Lookup Lookup
	Touch  Toucher // optional
	Log    *slog.Logger
	Now    func() time.Time

	mu      sync.Mutex
	touched map[string]time.Time
}

func (m *Middleware) now() time.Time {
	if m.Now != nil {
		return m.Now()
	}
	return time.Now()
}

// Handler wraps next; unauthenticated requests get 401 {"error":"unauthorized"}.
func (m *Middleware) Handler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := r.Header.Get(Header)
		if token == "" {
			unauthorized(w)
			return
		}
		id, err := m.Lookup.Lookup(r.Context(), token)
		if err != nil {
			if !errors.Is(err, ErrUnauthorized) {
				m.Log.Error("auth", "err", err)
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(http.StatusInternalServerError)
				_, _ = w.Write([]byte(`{"error":"internal"}`))
				return
			}
			unauthorized(w)
			return
		}
		m.touch(r.Context(), id.UserID)
		next.ServeHTTP(w, r.WithContext(WithIdentity(r.Context(), id)))
	})
}

func (m *Middleware) touch(ctx context.Context, userID string) {
	if m.Touch == nil {
		return
	}
	now := m.now()
	m.mu.Lock()
	if m.touched == nil || len(m.touched) > 10000 {
		m.touched = map[string]time.Time{}
	}
	last, ok := m.touched[userID]
	due := !ok || now.Sub(last) >= TouchEvery
	if due {
		m.touched[userID] = now
	}
	m.mu.Unlock()
	if !due {
		return
	}
	if err := m.Touch.Touch(ctx, userID); err != nil {
		m.Log.Warn("touch", "user", userID, "err", err)
	}
}

func unauthorized(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusUnauthorized)
	_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
}
