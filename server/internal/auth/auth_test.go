package auth

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type fakeLookup map[string]Identity

func (f fakeLookup) Lookup(_ context.Context, token string) (Identity, error) {
	if token == "boom" {
		return Identity{}, errors.New("db down")
	}
	id, ok := f[token]
	if !ok {
		return Identity{}, ErrUnauthorized
	}
	return id, nil
}

type countTouch map[string]int

func (c countTouch) Touch(_ context.Context, userID string) error {
	c[userID]++
	return nil
}

func TestMiddleware(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	touches := countTouch{}
	m := &Middleware{
		Lookup: fakeLookup{"good": {UserID: "u1", Email: "a@b.c", SessionCreatedAt: now.Add(-time.Hour)}},
		Touch:  touches, Log: slog.New(slog.NewTextHandler(io.Discard, nil)), Now: func() time.Time { return now },
	}
	var seen Identity
	h := m.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen, _ = FromContext(r.Context())
		w.WriteHeader(http.StatusNoContent)
	}))
	call := func(token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
		if token != "" {
			req.Header.Set(Header, token)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}

	for _, tok := range []string{"", "bad"} {
		rec := call(tok)
		if rec.Code != http.StatusUnauthorized || rec.Body.String() != `{"error":"unauthorized"}` {
			t.Fatalf("token %q: %d %s", tok, rec.Code, rec.Body)
		}
	}
	if rec := call("boom"); rec.Code != http.StatusInternalServerError || rec.Body.String() != `{"error":"internal"}` {
		t.Fatalf("lookup failure: %d %s", rec.Code, rec.Body)
	}
	if rec := call("good"); rec.Code != http.StatusNoContent || seen.UserID != "u1" || seen.Email != "a@b.c" {
		t.Fatalf("good: %d %+v", rec.Code, seen)
	}
	call("good")
	if touches["u1"] != 1 {
		t.Fatalf("touch throttled: %d", touches["u1"])
	}
	now = now.Add(TouchEvery)
	call("good")
	if touches["u1"] != 2 {
		t.Fatalf("touch after interval: %d", touches["u1"])
	}
}
