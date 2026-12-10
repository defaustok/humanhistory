package newsapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const testKey = "sk-test-SECRET-1234567890" // gitleaks:allow (fake key used to test redaction)

type recorded struct {
	path string
	body map[string]any
	url  string
}

// server replies with handler and records each request.
func server(t *testing.T, handler func(w http.ResponseWriter, r *http.Request, n int)) (*Client, *[]recorded) {
	t.Helper()
	var mu sync.Mutex
	var reqs []recorded
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		_ = json.Unmarshal(raw, &body)
		mu.Lock()
		reqs = append(reqs, recorded{path: r.URL.Path, body: body, url: r.URL.String()})
		n := len(reqs)
		mu.Unlock()
		handler(w, r, n)
	}))
	t.Cleanup(srv.Close)
	c := New(testKey, WithBaseURL(srv.URL), WithRetries(3, func(int) time.Duration { return time.Millisecond }))
	return c, &reqs
}

func fixture(t *testing.T, name string) []byte {
	t.Helper()
	b, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestMinuteStreamParsesFixtureAndSendsKeyInBody(t *testing.T) {
	data := fixture(t, "stream.json")
	c, reqs := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) { _, _ = w.Write(data) })
	after := time.Date(2026, 12, 9, 22, 0, 0, 0, time.UTC)
	res, err := c.MinuteStream(context.Background(), StreamQuery{
		Langs: []string{"eng", "rus"}, IgnoreSourceURIs: []string{"bbc.com"}, EndSourceRankPercentile: 30,
		MaxArticles: 100, UpdatesAfter: after, SkipArticlesWithoutEvent: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Articles) != 16 {
		t.Fatalf("articles = %d", len(res.Articles))
	}
	if !res.CurrTime.Equal(time.Date(2026, 12, 9, 23, 30, 0, 0, time.UTC)) {
		t.Fatalf("currTime = %v", res.CurrTime)
	}
	a := res.Articles[0]
	if a.URI == "" || a.EventURI != "eng-12258726" || a.Source.URI != "thejakartapost.com" || a.Rank() != 94626 || a.Lang != "eng" {
		t.Fatalf("first article: %+v", a)
	}
	if got := a.PublishedAt(); !got.Equal(time.Date(2026, 12, 9, 8, 33, 9, 0, time.UTC)) {
		t.Fatalf("published = %v", got)
	}
	last := res.Articles[len(res.Articles)-1]
	if last.EventURI != "" {
		t.Fatalf("null eventUri should decode as empty, got %q", last.EventURI)
	}

	r := (*reqs)[0]
	if r.path != "/api/v1/minuteStreamArticles" {
		t.Fatalf("path %s", r.path)
	}
	if strings.Contains(r.url, testKey) {
		t.Fatal("API key leaked into the URL")
	}
	if r.body["apiKey"] != testKey {
		t.Fatal("API key missing from body")
	}
	if r.body["recentActivityArticlesUpdatesAfterTm"] != "2026-12-09T22:00:00" ||
		r.body["recentActivityArticlesMaxArticleCount"] != float64(100) ||
		r.body["isDuplicateFilter"] != "skipDuplicates" || r.body["endSourceRankPercentile"] != float64(30) ||
		r.body["eventFilter"] != "skipArticlesWithoutEvent" {
		t.Fatalf("stream body: %v", r.body)
	}
}

func TestSearchParsesFixtureAndBuildsQuery(t *testing.T) {
	data := fixture(t, "search.json")
	c, reqs := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) { _, _ = w.Write(data) })
	res, err := c.Search(context.Background(), SearchQuery{
		Keywords: []string{"Formula 1", "Grand Prix"}, SourceLocationURIs: []string{"http://en.wikipedia.org/wiki/Ukraine"},
		DateStart: time.Date(2026, 12, 9, 13, 0, 0, 0, time.UTC), Count: 100,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Articles) != 5 || res.TotalResults != 1873 || res.Pages != 19 {
		t.Fatalf("search: %d articles, total %d, pages %d", len(res.Articles), res.TotalResults, res.Pages)
	}
	b := (*reqs)[0].body
	if (*reqs)[0].path != "/api/v1/article/getArticles" || b["keywordOper"] != "or" || b["dateStart"] != "2026-12-09" ||
		b["articlesSortBy"] != "date" || b["resultType"] != "articles" {
		t.Fatalf("search body: %v", b)
	}
}

func TestSearchRejectsTooManyKeywords(t *testing.T) {
	c, reqs := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) { _, _ = w.Write([]byte(`{}`)) })
	kw := make([]string, MaxKeywords+1)
	for i := range kw {
		kw[i] = "k"
	}
	if _, err := c.Search(context.Background(), SearchQuery{Keywords: kw}); !errors.Is(err, ErrTooManyKeywords) {
		t.Fatalf("err = %v", err)
	}
	if len(*reqs) != 0 {
		t.Fatal("request should not be sent")
	}
}

func TestUsageAndConcepts(t *testing.T) {
	c, reqs := server(t, func(w http.ResponseWriter, r *http.Request, _ int) {
		if r.URL.Path == "/api/v1/usage" {
			_, _ = w.Write([]byte(`{"availableTokens":2000,"usedTokens":13}`))
			return
		}
		_, _ = w.Write([]byte(`[{"uri":"http://en.wikipedia.org/wiki/Formula_One","type":"wiki","score":100,"label":{"eng":"Formula One"}}]`))
	})
	u, err := c.Usage(context.Background())
	if err != nil || u.AvailableTokens != 2000 || u.UsedTokens != 13 || u.Remaining() != 1987 {
		t.Fatalf("usage %+v err %v", u, err)
	}
	cs, err := c.SuggestConcepts(context.Background(), "Formula", "eng")
	if err != nil || len(cs) != 1 || cs[0].Label.Eng() != "Formula One" {
		t.Fatalf("concepts %+v err %v", cs, err)
	}
	if (*reqs)[1].body["prefix"] != "Formula" || (*reqs)[0].body["apiKey"] != testKey {
		t.Fatalf("bodies: %v / %v", (*reqs)[0].body, (*reqs)[1].body)
	}
}

func TestErrorBodyWithHTTP200IsAnErrorAndNeverLeaksTheKey(t *testing.T) {
	c, reqs := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) {
		_, _ = w.Write([]byte(`{"error":"Invalid API key ` + testKey + `"}`))
	})
	_, err := c.Usage(context.Background())
	var apiErr *APIError
	if !errors.As(err, &apiErr) || apiErr.Status != 200 {
		t.Fatalf("err = %#v", err)
	}
	if strings.Contains(err.Error(), testKey) {
		t.Fatalf("key leaked in error: %s", err)
	}
	if !strings.Contains(err.Error(), "Invalid API key") {
		t.Fatalf("message lost: %s", err)
	}
	if len(*reqs) != 1 {
		t.Fatalf("a 200 error body must not be retried, got %d requests", len(*reqs))
	}
}

func TestRetriesOn429And5xxThenSucceeds(t *testing.T) {
	c, reqs := server(t, func(w http.ResponseWriter, _ *http.Request, n int) {
		switch n {
		case 1:
			w.WriteHeader(http.StatusTooManyRequests)
		case 2:
			w.WriteHeader(http.StatusBadGateway)
			_, _ = w.Write([]byte(`<html>bad gateway</html>`))
		default:
			_, _ = w.Write([]byte(`{"availableTokens":10,"usedTokens":1}`))
		}
	})
	u, err := c.Usage(context.Background())
	if err != nil || u.AvailableTokens != 10 {
		t.Fatalf("usage %+v err %v", u, err)
	}
	if len(*reqs) != 3 {
		t.Fatalf("requests = %d", len(*reqs))
	}
}

func TestDoesNotRetry4xxAndGivesUpAfterMaxRetries(t *testing.T) {
	c, reqs := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"bad key ` + testKey + `"}`))
	})
	_, err := c.Usage(context.Background())
	var apiErr *APIError
	if !errors.As(err, &apiErr) || apiErr.Status != 401 || strings.Contains(err.Error(), testKey) {
		t.Fatalf("err = %v", err)
	}
	if len(*reqs) != 1 {
		t.Fatalf("4xx retried: %d", len(*reqs))
	}

	c2, reqs2 := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) { w.WriteHeader(http.StatusServiceUnavailable) })
	if _, err := c2.Usage(context.Background()); err == nil {
		t.Fatal("expected error")
	}
	if len(*reqs2) != 4 { // 1 + 3 retries
		t.Fatalf("requests = %d", len(*reqs2))
	}
}

func TestConcurrencyIsCapped(t *testing.T) {
	var cur, peak atomic.Int32
	c, _ := server(t, func(w http.ResponseWriter, _ *http.Request, _ int) {
		n := cur.Add(1)
		for {
			p := peak.Load()
			if n <= p || peak.CompareAndSwap(p, n) {
				break
			}
		}
		time.Sleep(20 * time.Millisecond)
		cur.Add(-1)
		_, _ = w.Write([]byte(`{"availableTokens":1,"usedTokens":0}`))
	})
	var wg sync.WaitGroup
	for range 12 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _ = c.Usage(context.Background())
		}()
	}
	wg.Wait()
	if peak.Load() > MaxConcurrent {
		t.Fatalf("peak concurrency %d > %d", peak.Load(), MaxConcurrent)
	}
}

func TestNoKeyConfigured(t *testing.T) {
	if _, err := New("").Usage(context.Background()); err == nil {
		t.Fatal("expected an error without a key")
	}
}
