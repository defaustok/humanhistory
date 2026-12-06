// Package publish tells the web app to drop cached pages after a day is (re)published.
package publish

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

// Revalidator calls the web app's /api/revalidate.
type Revalidator struct {
	URL    string
	Secret string
	HTTP   *http.Client
}

// Day revalidates the tags for one day plus the index and latest views.
func (r *Revalidator) Day(ctx context.Context, date string) error {
	if r.URL == "" || r.Secret == "" {
		return nil
	}
	body, _ := json.Marshal(map[string]any{"tags": []string{"day:" + date, "index", "latest"}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.URL, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.Secret)
	req.Header.Set("Content-Type", "application/json")
	c := r.HTTP
	if c == nil {
		c = &http.Client{Timeout: 15 * time.Second}
	}
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("revalidate: HTTP %d", resp.StatusCode)
	}
	return nil
}
