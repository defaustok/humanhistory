// Package hn queries the Hacker News Algolia API for a day's high-scoring stories.
package hn

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"sort"
	"time"

	"github.com/defaustok/humanhistory/server/internal/httpx"
)

// Story is a Hacker News story.
type Story struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	URL      string `json:"url,omitempty"`
	Points   int    `json:"points"`
	Comments int    `json:"comments"`
}

// Client queries Algolia.
type Client struct{ HTTP *httpx.Client }

// Top returns up to n stories created on day d with more than 100 points, by points.
func (c *Client) Top(ctx context.Context, d time.Time, n int) ([]Story, error) {
	from, to := d.Unix(), d.AddDate(0, 0, 1).Unix()
	q := url.Values{"tags": {"story"}, "hitsPerPage": {"200"}, "numericFilters": {fmt.Sprintf("created_at_i>%d,created_at_i<%d,points>100", from, to)}}
	u := "https://hn.algolia.com/api/v1/search?" + q.Encode()
	resp, err := c.HTTP.Get(ctx, u, httpx.Options{Accept: "application/json"})
	if err != nil {
		return nil, err
	}
	var out struct {
		Hits []struct {
			ObjectID    string `json:"objectID"`
			Title       string `json:"title"`
			URL         string `json:"url"`
			Points      int    `json:"points"`
			NumComments int    `json:"num_comments"`
		} `json:"hits"`
	}
	if err := json.Unmarshal(resp.Body, &out); err != nil {
		return nil, err
	}
	stories := make([]Story, 0, len(out.Hits))
	for _, h := range out.Hits {
		stories = append(stories, Story{ID: h.ObjectID, Title: h.Title, URL: h.URL, Points: h.Points, Comments: h.NumComments})
	}
	sort.Slice(stories, func(i, j int) bool { return stories[i].Points > stories[j].Points })
	if len(stories) > n {
		stories = stories[:n]
	}
	return stories, nil
}
