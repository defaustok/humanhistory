package api

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/defaustok/humanhistory/server/internal/day"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// newTestStore creates a throwaway database on TEST_DATABASE_URL's server, migrates it, and drops it afterwards.
func newTestStore(t *testing.T) *store.Store {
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
	name := fmt.Sprintf("hh_test_%d", time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(base)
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

func get(t *testing.T, h http.Handler, path string, hdr ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	for i := 0; i+1 < len(hdr); i += 2 {
		req.Header.Set(hdr[i], hdr[i+1])
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestAPIAgainstPostgres(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	essay := func(title string) store.Essay {
		return store.Essay{Title: title, Summary: "s", Essay: "Body *text*.", Tags: []string{"a", "b", "c"}, Significance: 42, WriterModel: "m", PromptVersion: "v1"}
	}
	for _, c := range []struct{ date, status string }{{"2023-10-05", "published"}, {"2023-10-06", "draft"}, {"2023-10-07", "published"}} {
		d, _ := day.Parse(c.date)
		if err := st.UpsertDay(ctx, d, "backfill"); err != nil {
			t.Fatal(err)
		}
		if err := st.SaveEssay(ctx, d, essay("T "+c.date), c.status); err != nil {
			t.Fatal(err)
		}
	}
	h := (&Server{Store: st, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}).Router()

	rec := get(t, h, "/v1/days/latest")
	if rec.Code != http.StatusOK {
		t.Fatalf("latest: %d %s", rec.Code, rec.Body)
	}
	var got Day
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Date != "2023-10-07" || got.Prev == nil || *got.Prev != "2023-10-05" || got.Next != nil || got.Significance != 42 {
		t.Fatalf("latest body: %+v", got)
	}

	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatal("missing ETag")
	}
	if rec := get(t, h, "/v1/days/latest", "If-None-Match", etag); rec.Code != http.StatusNotModified {
		t.Fatalf("conditional: %d", rec.Code)
	}

	if rec := get(t, h, "/v1/days/2023-10-06"); rec.Code != http.StatusNotFound {
		t.Fatalf("draft must be hidden: %d", rec.Code)
	}
	if rec := get(t, h, "/v1/days/2023-13-01"); rec.Code != http.StatusBadRequest {
		t.Fatalf("bad date: %d", rec.Code)
	}

	rec = get(t, h, "/v1/index")
	var idx struct {
		Days []struct{ Date, Title string } `json:"days"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &idx); err != nil {
		t.Fatal(err)
	}
	if len(idx.Days) != 2 || idx.Days[0].Date != "2023-10-05" || idx.Days[1].Date != "2023-10-07" {
		t.Fatalf("index: %+v", idx)
	}

	if rec := get(t, h, "/healthz"); rec.Code != http.StatusOK {
		t.Fatalf("healthz: %d", rec.Code)
	}
}
