// Package api serves the read-only JSON API consumed by the web app over the private network.
package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/defaustok/humanhistory/server/internal/day"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// Day is the public JSON shape (see docs/API.md).
type Day struct {
	Date         string    `json:"date"`
	Title        string    `json:"title"`
	Summary      string    `json:"summary"`
	Essay        string    `json:"essay"`
	Tags         []string  `json:"tags"`
	Significance int       `json:"significance"`
	QuietDay     bool      `json:"quiet_day"`
	PublishedAt  time.Time `json:"published_at"`
	Prev         *string   `json:"prev"`
	Next         *string   `json:"next"`
}

// Server holds dependencies.
type Server struct {
	Store *store.Store
	Log   *slog.Logger
}

// Router builds the HTTP handler.
func (s *Server) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.Recoverer, middleware.Timeout(15*time.Second))
	r.Get("/healthz", s.health)
	r.Get("/v1/days/latest", s.latest)
	r.Get("/v1/days/{date}", s.byDate)
	r.Get("/v1/index", s.index)
	return r
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.Store.Pool.Ping(ctx); err != nil {
		writeJSON(w, r, http.StatusServiceUnavailable, map[string]any{"ok": false})
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) latest(w http.ResponseWriter, r *http.Request) {
	d, err := s.Store.LatestPublishedDay(r.Context())
	s.respondDay(w, r, d, err)
}

func (s *Server) byDate(w http.ResponseWriter, r *http.Request) {
	t, err := day.Parse(chi.URLParam(r, "date"))
	if err != nil {
		writeJSON(w, r, http.StatusBadRequest, map[string]string{"error": "bad_date"})
		return
	}
	d, err := s.Store.PublishedDay(r.Context(), t)
	s.respondDay(w, r, d, err)
}

func (s *Server) respondDay(w http.ResponseWriter, r *http.Request, d store.Day, err error) {
	if errors.Is(err, store.ErrNotFound) {
		writeJSON(w, r, http.StatusNotFound, map[string]string{"error": "not_found"})
		return
	}
	if err != nil {
		s.Log.Error("day query", "err", err)
		writeJSON(w, r, http.StatusInternalServerError, map[string]string{"error": "internal"})
		return
	}
	prev, next, err := s.Store.Neighbors(r.Context(), d.Day)
	if err != nil {
		s.Log.Error("neighbors", "err", err)
	}
	out := Day{
		Date: day.Format(d.Day), Title: d.Title, Summary: d.Summary, Essay: d.Essay, Tags: nonNil(d.Tags),
		Significance: d.Significance, QuietDay: d.QuietDay, Prev: fmtPtr(prev), Next: fmtPtr(next),
	}
	if d.PublishedAt != nil {
		out.PublishedAt = d.PublishedAt.UTC()
	}
	writeJSON(w, r, http.StatusOK, out)
}

func (s *Server) index(w http.ResponseWriter, r *http.Request) {
	entries, err := s.Store.Index(r.Context())
	if err != nil {
		s.Log.Error("index", "err", err)
		writeJSON(w, r, http.StatusInternalServerError, map[string]string{"error": "internal"})
		return
	}
	type item struct {
		Date  string `json:"date"`
		Title string `json:"title"`
	}
	days := make([]item, 0, len(entries))
	for _, e := range entries {
		days = append(days, item{Date: day.Format(e.Date), Title: e.Title})
	}
	writeJSON(w, r, http.StatusOK, map[string]any{"days": days})
}

func writeJSON(w http.ResponseWriter, r *http.Request, status int, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		http.Error(w, "encode", http.StatusInternalServerError)
		return
	}
	sum := sha256.Sum256(b)
	etag := `"` + hex.EncodeToString(sum[:8]) + `"`
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if status == http.StatusOK {
		w.Header().Set("ETag", etag)
		w.Header().Set("Cache-Control", "public, max-age=60")
		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
	} else {
		w.Header().Set("Cache-Control", "no-store")
	}
	w.WriteHeader(status)
	_, _ = w.Write(b)
}

func fmtPtr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := day.Format(*t)
	return &s
}

func nonNil(v []string) []string {
	if v == nil {
		return []string{}
	}
	return v
}
