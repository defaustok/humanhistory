// Package api serves the private JSON API behind the Next.js proxy (see docs/API.md).
package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/defaustok/humanhistory/server/internal/auth"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/jobs"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// Error codes (docs/API.md).
const (
	codeUnauthorized   = "unauthorized"
	codeNotFound       = "not_found"
	codeBadRequest     = "bad_request"
	codeOnboarding     = "onboarding_required"
	codeLimit          = "limit"
	codeInternal       = "internal"
	codeReauthRequired = "reauth_required"
)

// maxBody caps request bodies (the largest legal body is 100 events).
const maxBody = 64 << 10

// Server holds dependencies.
type Server struct {
	Store    *store.Store
	Profiles *profile.Repo
	Feed     *feed.Repo
	Queue    *jobs.Queue
	Deep     llm.Allower // the deep budget: explainers and briefings
	Gov      llm.Allower // the monthly budget: localized views
	Auth     *auth.Middleware
	Log      *slog.Logger
	Now      func() time.Time
}

// New builds a Server on a store, a job queue and the budgets that decide whether deep work runs today.
func New(st *store.Store, q *jobs.Queue, deep, gov llm.Allower, log *slog.Logger) *Server {
	profiles := &profile.Repo{Pool: st.Pool}
	return &Server{
		Store: st, Profiles: profiles, Feed: &feed.Repo{Pool: st.Pool}, Queue: q, Deep: deep, Gov: gov, Log: log,
		Auth: &auth.Middleware{Lookup: auth.PGLookup{Pool: st.Pool}, Touch: profiles, Log: log},
	}
}

func (s *Server) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

// Router builds the HTTP handler.
func (s *Server) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.Recoverer, middleware.Timeout(15*time.Second))
	r.NotFound(func(w http.ResponseWriter, _ *http.Request) { writeError(w, http.StatusNotFound, codeNotFound) })
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusMethodNotAllowed, codeBadRequest)
	})
	r.Get("/healthz", s.health)
	r.Get("/v1/topics", s.topics)
	r.Group(func(r chi.Router) {
		r.Use(s.Auth.Handler)
		r.Get("/v1/me", s.getMe)
		r.Delete("/v1/me", s.deleteMe)
		r.Put("/v1/me/profile", s.putProfile)
		r.Get("/v1/me/interests", s.listInterests)
		r.Post("/v1/me/interests", s.addInterest)
		r.Put("/v1/me/interests/order", s.orderInterests)
		r.Delete("/v1/me/interests/{id}", s.deleteInterest)
		r.Get("/v1/me/memo", s.getMemo)
		r.Put("/v1/me/memo", s.putMemo)
		r.Delete("/v1/me/memo", s.deleteMemo)
		r.Post("/v1/me/tune", s.tune)
		r.Get("/v1/feed", s.listFeed)
		r.Get("/v1/feed/counts", s.counts)
		r.Post("/v1/feed/refresh", s.refresh)
		r.Post("/v1/feed/events", s.events)
		r.Post("/v1/feed/{id}/feedback", s.feedback)
		r.Post("/v1/feed/{id}/save", s.save)
		r.Post("/v1/feed/{id}/hide", s.hide)
		r.Get("/v1/feed/{id}/explainer", s.explainer)
		r.Get("/v1/interests/{id}/briefing", s.briefing)
	})
	return r
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.Store.Pool.Ping(ctx); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) topics(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"topics": feed.Topics, "styles": feed.Styles, "languages": feed.Languages})
}

// ---------- helpers ----------

func identity(r *http.Request) auth.Identity {
	id, _ := auth.FromContext(r.Context())
	return id
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		http.Error(w, `{"error":"internal"}`, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(b)
}

func writeError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, map[string]string{"error": code})
}

// fail maps an error to a response and logs unexpected ones.
func (s *Server) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, codeNotFound)
	case errors.Is(err, feed.ErrNotOnboarded):
		writeError(w, http.StatusConflict, codeOnboarding)
	case errors.Is(err, profile.ErrLimit):
		writeError(w, http.StatusBadRequest, codeLimit)
	default:
		s.Log.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
		writeError(w, http.StatusInternalServerError, codeInternal)
	}
}

// decode reads a JSON body into v; it answers 400 itself and returns false on failure.
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeError(w, http.StatusBadRequest, codeBadRequest)
		return false
	}
	return true
}

// pathID parses the {id} URL parameter; it answers 404 itself and returns false when it isn't a positive integer.
func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, codeNotFound)
		return 0, false
	}
	return id, true
}

func noContent(w http.ResponseWriter) { w.WriteHeader(http.StatusNoContent) }

func utc(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}
