// Package httpx is a polite HTTP client: per-host rate limits, robots.txt, retries, size caps.
package httpx

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/temoto/robotstxt"
	"golang.org/x/time/rate"
)

// ErrTooLarge is returned when a body exceeds the cap.
var ErrTooLarge = errors.New("response too large")

// StatusError is a non-2xx response.
type StatusError struct {
	Code int
	URL  string
}

func (e *StatusError) Error() string { return fmt.Sprintf("GET %s: HTTP %d", e.URL, e.Code) }

// Client is safe for concurrent use.
type Client struct {
	http      *http.Client
	ua        string
	agentName string
	maxBody   int64

	mu       sync.Mutex
	limiters map[string]*rate.Limiter
	robots   map[string]robotsEntry
	hostRPS  map[string]float64
}

type robotsEntry struct {
	data    *robotstxt.RobotsData
	fetched time.Time
}

// New creates a client with the given User-Agent.
func New(userAgent string) *Client {
	tr := &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          100,
		MaxIdleConnsPerHost:   8,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 20 * time.Second,
	}
	return &Client{
		http:      &http.Client{Transport: tr, Timeout: 60 * time.Second},
		ua:        userAgent,
		agentName: "HumanHistoryBot",
		maxBody:   8 << 20,
		limiters:  map[string]*rate.Limiter{},
		robots:    map[string]robotsEntry{},
		hostRPS: map[string]float64{
			"en.wikipedia.org":      2.4, // < 150 req/min (Wikimedia allows 200 with a contact UA)
			"wikimedia.org":         2.4,
			"data.gdeltproject.org": 4,
			"hn.algolia.com":        2,
			"archive.org":           0.8,
			"web.archive.org":       0.8,
		},
	}
}

func (c *Client) limiter(host string) *rate.Limiter {
	c.mu.Lock()
	defer c.mu.Unlock()
	if l, ok := c.limiters[host]; ok {
		return l
	}
	rps := 1.0
	if v, ok := c.hostRPS[host]; ok {
		rps = v
	}
	l := rate.NewLimiter(rate.Limit(rps), 1)
	c.limiters[host] = l
	return l
}

// Response is a fully read response.
type Response struct {
	Status      int
	Body        []byte
	ContentType string
	FinalURL    string
	Header      http.Header
}

// Options tune a request.
type Options struct {
	Accept      string
	MaxRetries  int   // default 3
	AllowStatus []int // statuses returned without error (e.g. 404)
}

// Get fetches a URL with rate limiting and retries on 429/5xx/network errors.
func (c *Client) Get(ctx context.Context, rawURL string, opt Options) (*Response, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return nil, err
	}
	retries := opt.MaxRetries
	if retries == 0 {
		retries = 3
	}
	var lastErr error
	for attempt := 0; attempt <= retries; attempt++ {
		if err := c.limiter(u.Hostname()).Wait(ctx); err != nil {
			return nil, err
		}
		resp, wait, err := c.do(ctx, rawURL, opt)
		if err == nil {
			return resp, nil
		}
		lastErr = err
		var se *StatusError
		retryable := wait > 0 || !errors.As(err, &se) || se.Code >= 500
		if errors.Is(err, ErrTooLarge) || ctx.Err() != nil || !retryable {
			return nil, err
		}
		if wait == 0 {
			wait = time.Duration(1<<attempt)*time.Second + time.Duration(rand.IntN(500))*time.Millisecond
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(wait):
		}
	}
	return nil, lastErr
}

func (c *Client) do(ctx context.Context, rawURL string, opt Options) (*Response, time.Duration, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", c.ua)
	req.Header.Set("Accept-Language", "en")
	if opt.Accept != "" {
		req.Header.Set("Accept", opt.Accept)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusServiceUnavailable {
		wait := 5 * time.Second
		if s, err := strconv.Atoi(resp.Header.Get("Retry-After")); err == nil && s > 0 && s < 600 {
			wait = time.Duration(s) * time.Second
		}
		return nil, wait, &StatusError{Code: resp.StatusCode, URL: rawURL}
	}
	ok := resp.StatusCode >= 200 && resp.StatusCode < 300
	for _, s := range opt.AllowStatus {
		if resp.StatusCode == s {
			ok = true
		}
	}
	if !ok {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return nil, 0, &StatusError{Code: resp.StatusCode, URL: rawURL}
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, c.maxBody+1))
	if err != nil {
		return nil, 0, err
	}
	if int64(len(body)) > c.maxBody {
		return nil, 0, ErrTooLarge
	}
	return &Response{
		Status: resp.StatusCode, Body: body, ContentType: resp.Header.Get("Content-Type"),
		FinalURL: resp.Request.URL.String(), Header: resp.Header,
	}, 0, nil
}

// RobotsAllowed reports whether robots.txt permits our agent (or "*") to fetch the URL.
// Unreachable or missing robots.txt is treated as allowed (standard crawler behaviour).
func (c *Client) RobotsAllowed(ctx context.Context, rawURL string) bool {
	u, err := url.Parse(rawURL)
	if err != nil {
		return false
	}
	host := u.Scheme + "://" + u.Host
	c.mu.Lock()
	ent, ok := c.robots[host]
	c.mu.Unlock()
	if !ok || time.Since(ent.fetched) > 24*time.Hour {
		data := c.fetchRobots(ctx, host+"/robots.txt")
		ent = robotsEntry{data: data, fetched: time.Now()}
		c.mu.Lock()
		c.robots[host] = ent
		c.mu.Unlock()
	}
	if ent.data == nil {
		return true
	}
	path := u.EscapedPath()
	if u.RawQuery != "" {
		path += "?" + u.RawQuery
	}
	if path == "" {
		path = "/"
	}
	return ent.data.TestAgent(path, c.agentName)
}

func (c *Client) fetchRobots(ctx context.Context, robotsURL string) *robotstxt.RobotsData {
	resp, err := c.Get(ctx, robotsURL, Options{MaxRetries: 1, AllowStatus: []int{401, 403, 404, 410}})
	if err != nil {
		return nil
	}
	data, err := robotstxt.FromStatusAndBytes(resp.Status, resp.Body)
	if err != nil {
		return nil
	}
	return data
}

// Domain returns the registrable-ish host of a URL without "www.".
func Domain(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	return strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
}
