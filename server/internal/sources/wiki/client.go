package wiki

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/httpx"
)

const apiURL = "https://en.wikipedia.org/w/api.php"

// ErrMissing means the page/revision doesn't exist.
var ErrMissing = errors.New("wiki: missing")

// Client talks to the MediaWiki Action API and the Wikimedia Analytics API.
type Client struct{ HTTP *httpx.Client }

func (c *Client) api(ctx context.Context, params url.Values, out any) error {
	params.Set("format", "json")
	params.Set("formatversion", "2")
	resp, err := c.HTTP.Get(ctx, apiURL+"?"+params.Encode(), httpx.Options{Accept: "application/json"})
	if err != nil {
		return err
	}
	var e struct {
		Error *struct{ Code, Info string } `json:"error"`
	}
	if json.Unmarshal(resp.Body, &e) == nil && e.Error != nil {
		if e.Error.Code == "missingtitle" || e.Error.Code == "nosuchrevid" {
			return ErrMissing
		}
		return fmt.Errorf("wiki api: %s: %s", e.Error.Code, e.Error.Info)
	}
	return json.Unmarshal(resp.Body, out)
}

// CurrentEventsTitle returns the portal page title for a day.
func CurrentEventsTitle(d time.Time) string {
	return fmt.Sprintf("Portal:Current events/%d %s %d", d.Year(), d.Month().String(), d.Day())
}

// CurrentEvents fetches and parses the Current Events page for a day.
func (c *Client) CurrentEvents(ctx context.Context, d time.Time) ([]Item, error) {
	var out struct {
		Parse struct {
			Wikitext string `json:"wikitext"`
		} `json:"parse"`
	}
	p := url.Values{"action": {"parse"}, "page": {CurrentEventsTitle(d)}, "prop": {"wikitext"}}
	if err := c.api(ctx, p, &out); err != nil {
		return nil, err
	}
	return ParseCurrentEvents(out.Parse.Wikitext), nil
}

// Revision identifies an article revision.
type Revision struct {
	Title     string
	RevID     int64
	Timestamp time.Time
}

// RevisionAsOf returns the latest revision of title at or before t (redirects resolved).
func (c *Client) RevisionAsOf(ctx context.Context, title string, t time.Time) (Revision, error) {
	var out struct {
		Query struct {
			Pages []struct {
				Title     string `json:"title"`
				Missing   bool   `json:"missing"`
				Revisions []struct {
					RevID     int64     `json:"revid"`
					Timestamp time.Time `json:"timestamp"`
				} `json:"revisions"`
			} `json:"pages"`
		} `json:"query"`
	}
	p := url.Values{
		"action": {"query"}, "prop": {"revisions"}, "titles": {title}, "redirects": {"1"},
		"rvlimit": {"1"}, "rvdir": {"older"}, "rvstart": {t.UTC().Format(time.RFC3339)}, "rvprop": {"ids|timestamp"},
	}
	if err := c.api(ctx, p, &out); err != nil {
		return Revision{}, err
	}
	if len(out.Query.Pages) == 0 || out.Query.Pages[0].Missing || len(out.Query.Pages[0].Revisions) == 0 {
		return Revision{}, ErrMissing
	}
	pg := out.Query.Pages[0]
	return Revision{Title: pg.Title, RevID: pg.Revisions[0].RevID, Timestamp: pg.Revisions[0].Timestamp}, nil
}

// RevisionParagraphs fetches a revision's rendered HTML and returns its prose paragraphs.
func (c *Client) RevisionParagraphs(ctx context.Context, revid int64) ([]Paragraph, error) {
	var out struct {
		Parse struct {
			Text string `json:"text"`
		} `json:"parse"`
	}
	p := url.Values{
		"action": {"parse"}, "oldid": {fmt.Sprint(revid)}, "prop": {"text"},
		"disabletoc": {"1"}, "disableeditsection": {"1"}, "disablelimitreport": {"1"},
	}
	if err := c.api(ctx, p, &out); err != nil {
		return nil, err
	}
	return HTMLParagraphs(strings.NewReader(out.Parse.Text))
}

// PageView is one entry in the daily top list.
type PageView struct {
	Article string `json:"a"`
	Views   int    `json:"v"`
}

// PageviewsTop returns the top ~1000 most viewed English Wikipedia articles on a day.
func (c *Client) PageviewsTop(ctx context.Context, d time.Time) ([]PageView, error) {
	u := fmt.Sprintf("https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia.org/all-access/%04d/%02d/%02d", d.Year(), int(d.Month()), d.Day())
	resp, err := c.HTTP.Get(ctx, u, httpx.Options{Accept: "application/json", AllowStatus: []int{404}})
	if err != nil {
		return nil, err
	}
	if resp.Status == 404 {
		return nil, ErrMissing
	}
	var out struct {
		Items []struct {
			Articles []struct {
				Article string `json:"article"`
				Views   int    `json:"views"`
			} `json:"articles"`
		} `json:"items"`
	}
	if err := json.NewDecoder(bytes.NewReader(resp.Body)).Decode(&out); err != nil {
		return nil, err
	}
	if len(out.Items) == 0 {
		return nil, ErrMissing
	}
	pv := make([]PageView, 0, len(out.Items[0].Articles))
	for _, a := range out.Items[0].Articles {
		pv = append(pv, PageView{Article: a.Article, Views: a.Views})
	}
	return pv, nil
}

// ArticleURL returns the canonical URL for a revision.
func ArticleURL(title string, revid int64) string {
	return fmt.Sprintf("https://en.wikipedia.org/w/index.php?title=%s&oldid=%d", url.QueryEscape(strings.ReplaceAll(title, " ", "_")), revid)
}
