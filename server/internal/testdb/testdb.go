// Package testdb gives integration tests a throwaway, migrated Postgres database.
package testdb

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/defaustok/humanhistory/server/internal/store"
)

// New creates a database on TEST_DATABASE_URL's server, migrates it, and drops it when the test ends.
// The test is skipped when TEST_DATABASE_URL is not set.
func New(t *testing.T) *store.Store {
	t.Helper()
	base := os.Getenv("TEST_DATABASE_URL")
	if base == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, base)
	if err != nil {
		t.Fatal(err)
	}
	name := fmt.Sprintf("glyphier_test_%d", time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(base)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	st, err := store.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		st.Close()
		_, _ = admin.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)")
		_ = admin.Close(ctx)
	})
	if err := st.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	return st
}

// User inserts a user (and optionally an onboarded profile) and a session token valid for an hour.
func User(t *testing.T, st *store.Store, email string, onboarded bool) (userID, token string) {
	t.Helper()
	ctx := context.Background()
	if err := st.Pool.QueryRow(ctx, `INSERT INTO users (email, email_verified) VALUES ($1, true) RETURNING id::text`, email).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	token = fmt.Sprintf("tok-%s-%d", userID[:8], time.Now().UnixNano())
	if _, err := st.Pool.Exec(ctx, `INSERT INTO session (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, userID, token); err != nil {
		t.Fatal(err)
	}
	if onboarded {
		if _, err := st.Pool.Exec(ctx, `INSERT INTO profiles (user_id, language, country, style, onboarded_at, last_active_at)
			VALUES ($1, 'en', 'UA', 'brief', now(), now())`, userID); err != nil {
			t.Fatal(err)
		}
	}
	return userID, token
}
