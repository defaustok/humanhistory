package publisher

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/markusmobius/go-trafilatura/v2"

	"github.com/defaustok/humanhistory/server/internal/httpx"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// Result of fetching one URL. Status is one of:
// ok | blocked_policy | blocked_robots | paywall | gone | thin | error.
type Result struct {
	URL       string
	FinalURL  string
	Domain    string
	Kind      string // publisher | wayback
	Status    string
	Title     string
	Text      string
	WordCount int
	Err       string
}

// Fetcher retrieves and extracts article text.
type Fetcher struct {
	HTTP           *httpx.Client
	WaybackEnabled bool
	MinWords       int
}

// Fetch applies policy, fetches and extracts. For days older than 14 days, a dead or thin page
// falls back to the closest Wayback Machine snapshot (same policy).
func (f *Fetcher) Fetch(ctx context.Context, rawURL string, d time.Time) Result {
	u := textutil.CanonicalURL(rawURL)
	r := Result{URL: u, Domain: httpx.Domain(u), Kind: "publisher"}
	switch {
	case Denied(r.Domain):
		r.Status = "blocked_policy"
		return r
	case Paywalled(r.Domain):
		r.Status = "paywall"
		return r
	case !f.HTTP.RobotsAllowed(ctx, u):
		r.Status = "blocked_robots"
		return r
	}
	f.fetchExtract(ctx, u, &r)
	old := time.Since(d) > 14*24*time.Hour
	if f.WaybackEnabled && old && (r.Status == "gone" || r.Status == "thin" || r.Status == "error") {
		if wb := f.wayback(ctx, u, d); wb.Status == "ok" {
			return wb
		}
	}
	return r
}

func (f *Fetcher) fetchExtract(ctx context.Context, u string, r *Result) {
	resp, err := f.HTTP.Get(ctx, u, httpx.Options{Accept: "text/html,application/xhtml+xml", MaxRetries: 1})
	if err != nil {
		var se *httpx.StatusError
		if errors.As(err, &se) && (se.Code == 404 || se.Code == 410) {
			r.Status = "gone"
		} else if errors.As(err, &se) && (se.Code == 401 || se.Code == 402 || se.Code == 403) {
			r.Status = "paywall"
		} else {
			r.Status = "error"
		}
		r.Err = err.Error()
		return
	}
	r.FinalURL = resp.FinalURL
	if ct := strings.ToLower(resp.ContentType); ct != "" && !strings.Contains(ct, "html") {
		r.Status = "error"
		r.Err = "content-type " + ct
		return
	}
	title, text := extract(resp.Body, resp.FinalURL)
	r.Title, r.Text, r.WordCount = title, text, textutil.WordCount(text)
	min := f.MinWords
	if min == 0 {
		min = 150
	}
	if r.WordCount < min {
		r.Status = "thin"
		return
	}
	r.Status = "ok"
}

func extract(body []byte, pageURL string) (title, text string) {
	pu, _ := url.Parse(pageURL)
	res, err := trafilatura.Extract(bytes.NewReader(body), trafilatura.Options{
		OriginalURL: pu, EnableFallback: true, ExcludeComments: true, ExcludeTables: true, Deduplicate: true,
	})
	if err != nil || res == nil {
		return "", ""
	}
	return res.Metadata.Title, strings.TrimSpace(res.ContentText)
}

func (f *Fetcher) wayback(ctx context.Context, u string, d time.Time) Result {
	r := Result{URL: u, Domain: httpx.Domain(u), Kind: "wayback"}
	api := fmt.Sprintf("https://archive.org/wayback/available?url=%s&timestamp=%s", url.QueryEscape(u), d.Format("20060102"))
	resp, err := f.HTTP.Get(ctx, api, httpx.Options{Accept: "application/json", MaxRetries: 1})
	if err != nil {
		r.Status, r.Err = "error", err.Error()
		return r
	}
	var av struct {
		Archived struct {
			Closest struct {
				Available bool   `json:"available"`
				Timestamp string `json:"timestamp"`
				Status    string `json:"status"`
			} `json:"closest"`
		} `json:"archived_snapshots"`
	}
	if json.Unmarshal(resp.Body, &av) != nil || !av.Archived.Closest.Available || av.Archived.Closest.Status != "200" {
		r.Status = "gone"
		return r
	}
	snap := fmt.Sprintf("https://web.archive.org/web/%sid_/%s", av.Archived.Closest.Timestamp, u)
	if !f.HTTP.RobotsAllowed(ctx, snap) {
		r.Status = "blocked_robots"
		return r
	}
	f.fetchExtract(ctx, snap, &r)
	r.FinalURL = snap
	return r
}
