// Package gdelt reads GDELT 2.0 Events export files (15-minute slices) for a UTC day.
// Measured 2026-12-06: ~60 KB zipped / ~220 distinct URLs per slice → ~6 MB and ~20k URLs per day.
// GDELT allows commercial use with a citation (credited in the site footer).
package gdelt

import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/defaustok/humanhistory/server/internal/httpx"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// URLDoc is one distinct article URL seen by GDELT on the day.
type URLDoc struct {
	URL     string
	Domain  string
	Tokens  []string
	Country string  // ActionGeo country (FIPS)
	Tone    float64 // AvgTone
	Events  int     // number of event rows citing this URL
}

// Client downloads GDELT files.
type Client struct{ HTTP *httpx.Client }

// DayURLs downloads all 96 export slices of day d and returns distinct article URLs.
func (c *Client) DayURLs(ctx context.Context, d time.Time) ([]URLDoc, error) {
	type res struct {
		rows [][]string
		err  error
	}
	slots := make(chan time.Time)
	results := make(chan res)
	var wg sync.WaitGroup
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for t := range slots {
				rows, err := c.slice(ctx, t)
				results <- res{rows, err}
			}
		}()
	}
	go func() {
		defer close(slots)
		for t := d; t.Before(d.AddDate(0, 0, 1)); t = t.Add(15 * time.Minute) {
			select {
			case slots <- t:
			case <-ctx.Done():
				return
			}
		}
	}()
	go func() { wg.Wait(); close(results) }()

	byURL := map[string]*URLDoc{}
	var order []string
	okSlices, failed := 0, 0
	for r := range results {
		if r.err != nil {
			failed++
			continue
		}
		okSlices++
		for _, f := range r.rows {
			raw := f[len(f)-1]
			if !strings.HasPrefix(raw, "http") {
				continue
			}
			u := textutil.CanonicalURL(raw)
			doc, ok := byURL[u]
			if !ok {
				tone, _ := strconv.ParseFloat(f[34], 64)
				doc = &URLDoc{URL: u, Domain: httpx.Domain(u), Tokens: textutil.SlugTokens(u), Country: f[53], Tone: tone}
				byURL[u] = doc
				order = append(order, u)
			}
			doc.Events++
		}
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if okSlices == 0 {
		return nil, fmt.Errorf("gdelt: no slices for %s (%d failed)", d.Format("2006-01-02"), failed)
	}
	out := make([]URLDoc, 0, len(order))
	for _, u := range order {
		out = append(out, *byURL[u])
	}
	return out, nil
}

var errMissing = errors.New("gdelt: missing slice")

func (c *Client) slice(ctx context.Context, t time.Time) ([][]string, error) {
	u := fmt.Sprintf("https://data.gdeltproject.org/gdeltv2/%s.export.CSV.zip", t.UTC().Format("20060102150405"))
	resp, err := c.HTTP.Get(ctx, u, httpx.Options{AllowStatus: []int{404}, MaxRetries: 2})
	if err != nil {
		return nil, err
	}
	if resp.Status == 404 {
		return nil, errMissing
	}
	return parseZip(resp.Body)
}

func parseZip(b []byte) ([][]string, error) {
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, err
	}
	var rows [][]string
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			return nil, err
		}
		rs, err := parseTSV(rc)
		_ = rc.Close()
		if err != nil {
			return nil, err
		}
		rows = append(rows, rs...)
	}
	return rows, nil
}

func parseTSV(r io.Reader) ([][]string, error) {
	var rows [][]string
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 1<<20), 4<<20)
	for sc.Scan() {
		f := strings.Split(sc.Text(), "\t")
		if len(f) < 61 {
			continue
		}
		rows = append(rows, f)
	}
	return rows, sc.Err()
}
