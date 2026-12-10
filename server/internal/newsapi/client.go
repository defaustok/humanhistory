// Package newsapi is a small client for NewsAPI.ai / Event Registry.
//
// Every request is a JSON POST with the API key in the body: the key never appears in a URL,
// a log line or an error string.
package newsapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// DefaultBaseURL is the Event Registry API host.
const DefaultBaseURL = "https://eventregistry.org"

// MaxKeywords is the free plan's limit of keywords per query.
const MaxKeywords = 15

// MaxConcurrent caps simultaneous requests to Event Registry.
const MaxConcurrent = 5

// ErrTooManyKeywords is returned before sending a query with more than MaxKeywords keywords.
var ErrTooManyKeywords = fmt.Errorf("at most %d keywords per query", MaxKeywords)

// APIError is an error reported by Event Registry, either as a non-2xx status or as {"error": "..."} with HTTP 200.
type APIError struct {
	Status  int
	Path    string
	Message string
}

func (e *APIError) Error() string {
	if e.Message == "" {
		return fmt.Sprintf("event registry %s: HTTP %d", e.Path, e.Status)
	}
	return fmt.Sprintf("event registry %s: HTTP %d: %s", e.Path, e.Status, e.Message)
}

// Retryable reports whether the request may succeed when repeated.
func (e *APIError) Retryable() bool { return e.Status == http.StatusTooManyRequests || e.Status >= 500 }

// Client calls Event Registry. It is safe for concurrent use.
type Client struct {
	baseURL    string
	key        string
	http       *http.Client
	sem        chan struct{}
	maxRetries int
	backoff    func(attempt int) time.Duration
}

// Option customizes a Client.
type Option func(*Client)

// WithBaseURL points the client at another host (tests).
func WithBaseURL(u string) Option { return func(c *Client) { c.baseURL = strings.TrimRight(u, "/") } }

// WithHTTPClient replaces the HTTP client.
func WithHTTPClient(h *http.Client) Option { return func(c *Client) { c.http = h } }

// WithRetries sets the number of retries on 429/5xx and the backoff schedule.
func WithRetries(n int, backoff func(attempt int) time.Duration) Option {
	return func(c *Client) {
		c.maxRetries = n
		if backoff != nil {
			c.backoff = backoff
		}
	}
}

// New builds a client for an API key.
func New(apiKey string, opts ...Option) *Client {
	c := &Client{
		baseURL:    DefaultBaseURL,
		key:        strings.TrimSpace(apiKey),
		http:       &http.Client{Timeout: 90 * time.Second},
		sem:        make(chan struct{}, MaxConcurrent),
		maxRetries: 3,
		backoff: func(attempt int) time.Duration {
			return time.Duration(1<<attempt)*time.Second + time.Duration(rand.IntN(500))*time.Millisecond
		},
	}
	for _, o := range opts {
		o(c)
	}
	return c
}

// MinuteStream returns articles collected after q.UpdatesAfter (at most q.MaxArticles; 100 articles = 1 token).
func (c *Client) MinuteStream(ctx context.Context, q StreamQuery) (StreamResult, error) {
	body := map[string]any{
		"dataType":                              []string{"news"},
		"isDuplicateFilter":                     "skipDuplicates",
		"recentActivityArticlesMaxArticleCount": max(1, q.MaxArticles),
		"articleBodyLen":                        bodyLen(q.BodyLen),
	}
	addReturnInfo(body)
	if len(q.Langs) > 0 {
		body["lang"] = q.Langs
	}
	if len(q.IgnoreSourceURIs) > 0 {
		body["ignoreSourceUri"] = q.IgnoreSourceURIs
	}
	if q.EndSourceRankPercentile > 0 {
		body["endSourceRankPercentile"] = q.EndSourceRankPercentile
	}
	if !q.UpdatesAfter.IsZero() {
		body["recentActivityArticlesUpdatesAfterTm"] = FormatTm(q.UpdatesAfter)
	}
	if q.SkipArticlesWithoutEvent {
		body["eventFilter"] = "skipArticlesWithoutEvent"
	}
	var resp struct {
		RecentActivityArticles struct {
			Activity []Article `json:"activity"`
			CurrTime string    `json:"currTime"`
		} `json:"recentActivityArticles"`
	}
	if err := c.post(ctx, "/api/v1/minuteStreamArticles", body, &resp); err != nil {
		return StreamResult{}, err
	}
	return StreamResult{Articles: resp.RecentActivityArticles.Activity, CurrTime: parseTime(resp.RecentActivityArticles.CurrTime)}, nil
}

// Search runs getArticles (1 token per call for recent articles).
func (c *Client) Search(ctx context.Context, q SearchQuery) (SearchResult, error) {
	if len(q.Keywords) > MaxKeywords {
		return SearchResult{}, ErrTooManyKeywords
	}
	body := map[string]any{
		"resultType":        "articles",
		"articlesPage":      1,
		"articlesCount":     min(100, max(1, q.Count)),
		"dataType":          []string{"news"},
		"isDuplicateFilter": "skipDuplicates",
		"articleBodyLen":    bodyLen(q.BodyLen),
	}
	addReturnInfo(body)
	if len(q.Keywords) > 0 {
		body["keyword"] = q.Keywords
		body["keywordOper"] = "or"
		body["keywordLoc"] = cmpOr(q.KeywordLoc, "title,body")
	}
	if len(q.ConceptURIs) > 0 {
		body["conceptUri"] = q.ConceptURIs
		body["conceptOper"] = "or"
	}
	if len(q.SourceLocationURIs) > 0 {
		body["sourceLocationUri"] = q.SourceLocationURIs
	}
	if len(q.Langs) > 0 {
		body["lang"] = q.Langs
	}
	if len(q.IgnoreSourceURIs) > 0 {
		body["ignoreSourceUri"] = q.IgnoreSourceURIs
	}
	if q.EndSourceRankPercentile > 0 {
		body["endSourceRankPercentile"] = q.EndSourceRankPercentile
	}
	if !q.DateStart.IsZero() {
		body["dateStart"] = q.DateStart.UTC().Format("2006-01-02")
	}
	body["articlesSortBy"] = cmpOr(q.SortBy, "date")
	if q.SkipArticlesWithoutEvent {
		body["eventFilter"] = "skipArticlesWithoutEvent"
	}
	var resp struct {
		Articles struct {
			Results      []Article `json:"results"`
			TotalResults int       `json:"totalResults"`
			Pages        int       `json:"pages"`
		} `json:"articles"`
	}
	if err := c.post(ctx, "/api/v1/article/getArticles", body, &resp); err != nil {
		return SearchResult{}, err
	}
	return SearchResult{Articles: resp.Articles.Results, TotalResults: resp.Articles.TotalResults, Pages: resp.Articles.Pages}, nil
}

// Usage returns the key's token balance (free: costs no tokens).
func (c *Client) Usage(ctx context.Context) (Usage, error) {
	var u Usage
	err := c.post(ctx, "/api/v1/usage", map[string]any{}, &u)
	return u, err
}

// SuggestConcepts maps a label prefix to concept URIs (lang is ISO 639-3, e.g. "eng").
func (c *Client) SuggestConcepts(ctx context.Context, prefix, lang string) ([]Concept, error) {
	var out []Concept
	err := c.post(ctx, "/api/v1/suggestConceptsFast", map[string]any{"prefix": prefix, "lang": cmpOr(lang, "eng")}, &out)
	return out, err
}

// addReturnInfo asks for the article fields ingestion stores.
func addReturnInfo(body map[string]any) {
	body["includeArticleBody"] = true
	body["includeArticleEventUri"] = true
	body["includeArticleConcepts"] = true
	body["includeArticleCategories"] = true
	body["includeConceptLabel"] = true
	body["includeSourceTitle"] = true
	body["includeSourceLocation"] = true
	body["includeSourceRanking"] = true
}

func bodyLen(n int) int {
	if n <= 0 {
		return -1
	}
	return n
}

func cmpOr(v, def string) string {
	if v == "" {
		return def
	}
	return v
}

// post sends one request with retries on 429/5xx and decodes the JSON reply into out.
func (c *Client) post(ctx context.Context, path string, body map[string]any, out any) error {
	if c.key == "" {
		return errors.New("event registry: no API key configured")
	}
	payload := make(map[string]any, len(body)+1)
	for k, v := range body {
		payload[k] = v
	}
	payload["apiKey"] = c.key
	raw, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("event registry %s: encode: %w", path, err)
	}
	select {
	case c.sem <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}
	defer func() { <-c.sem }()

	var lastErr error
	for attempt := 0; attempt <= c.maxRetries; attempt++ {
		wait, err := c.once(ctx, path, raw, out)
		if err == nil {
			return nil
		}
		lastErr = err
		var apiErr *APIError
		if ctx.Err() != nil || (errors.As(err, &apiErr) && !apiErr.Retryable()) || attempt == c.maxRetries {
			break
		}
		if wait <= 0 {
			wait = c.backoff(attempt)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(wait):
		}
	}
	return lastErr
}

// once performs a single HTTP exchange. It returns a server-requested wait (Retry-After) for 429/503.
func (c *Client) once(ctx context.Context, path string, raw []byte, out any) (time.Duration, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, bytes.NewReader(raw))
	if err != nil {
		return 0, fmt.Errorf("event registry %s: %w", path, err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Glyphier/1.0")
	resp, err := c.http.Do(req)
	if err != nil {
		return 0, fmt.Errorf("event registry %s: %s", path, c.redact(err.Error()))
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 64<<20))
	if err != nil {
		return 0, fmt.Errorf("event registry %s: read: %w", path, err)
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		var wait time.Duration
		if s, err := strconv.Atoi(resp.Header.Get("Retry-After")); err == nil && s > 0 && s < 600 {
			wait = time.Duration(s) * time.Second
		}
		return wait, &APIError{Status: resp.StatusCode, Path: path, Message: c.redact(errorMessage(data))}
	}
	if msg := errorMessage(data); msg != "" {
		return 0, &APIError{Status: resp.StatusCode, Path: path, Message: c.redact(msg)}
	}
	if err := json.Unmarshal(data, out); err != nil {
		return 0, fmt.Errorf("event registry %s: decode: %w", path, err)
	}
	return 0, nil
}

// errorMessage extracts {"error": "..."} (string or object) from a body; "" when there is none.
func errorMessage(data []byte) string {
	data = bytes.TrimSpace(data)
	if len(data) == 0 || data[0] != '{' {
		if len(data) > 0 && data[0] != '[' {
			return truncate(string(data), 200)
		}
		return ""
	}
	var e struct {
		Error json.RawMessage `json:"error"`
	}
	if json.Unmarshal(data, &e) != nil || len(e.Error) == 0 || string(e.Error) == "null" {
		return ""
	}
	var s string
	if json.Unmarshal(e.Error, &s) == nil {
		return truncate(s, 300)
	}
	return truncate(string(e.Error), 300)
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}

// redact removes the API key from a message in case the server or transport echoes it.
func (c *Client) redact(s string) string {
	if c.key == "" {
		return s
	}
	return strings.ReplaceAll(s, c.key, "[redacted]")
}
