package newsapi

import (
	"strings"
	"time"
)

// Article is one Event Registry article (only the fields Glyphier uses).
type Article struct {
	URI         string     `json:"uri"`
	URL         string     `json:"url"`
	Title       string     `json:"title"`
	Body        string     `json:"body"`
	Lang        string     `json:"lang"` // ISO 639-3, e.g. "eng"
	Date        string     `json:"date"`
	Time        string     `json:"time"`
	DateTime    string     `json:"dateTime"`    // when Event Registry collected it (UTC)
	DateTimePub string     `json:"dateTimePub"` // when the publisher says it was published (UTC)
	EventURI    string     `json:"eventUri"`    // null in JSON → ""
	IsDuplicate bool       `json:"isDuplicate"`
	Relevance   float64    `json:"relevance"`
	Wgt         float64    `json:"wgt"`
	Source      Source     `json:"source"`
	Concepts    []Concept  `json:"concepts"`
	Categories  []Category `json:"categories"`
}

// Source is the publisher of an article.
type Source struct {
	URI      string    `json:"uri"` // a domain, e.g. "thejakartapost.com"
	Title    string    `json:"title"`
	Location *Location `json:"location"`
	Ranking  *Ranking  `json:"ranking"`
}

// Location is a place or country attached to a source.
type Location struct {
	Type    string    `json:"type"`
	Label   Label     `json:"label"`
	Country *Location `json:"country"`
}

// Country returns the English name of the source's country, or "" when unknown.
func (s Source) Country() string {
	switch {
	case s.Location == nil:
		return ""
	case s.Location.Type == "country":
		return s.Location.Label.Eng()
	case s.Location.Country != nil:
		return s.Location.Country.Label.Eng()
	}
	return ""
}

// Ranking carries the source importance (lower importanceRank = more important).
type Ranking struct {
	ImportanceRank int `json:"importanceRank"`
}

// Label is a multilingual label keyed by ISO 639-3.
type Label map[string]string

// Eng returns the English label, or any label when there is no English one.
func (l Label) Eng() string {
	if v := l["eng"]; v != "" {
		return v
	}
	for _, v := range l {
		return v
	}
	return ""
}

// Concept is an entity or keyword concept (Wikipedia-backed).
type Concept struct {
	URI   string `json:"uri"`
	Type  string `json:"type"`
	Score int    `json:"score"`
	Label Label  `json:"label"`
}

// Category is a DMOZ-like category.
type Category struct {
	URI   string `json:"uri"`
	Label string `json:"label"`
	Wgt   int    `json:"wgt"`
}

// Rank returns the source importance rank, or 0 when unknown.
func (a Article) Rank() int {
	if a.Source.Ranking == nil {
		return 0
	}
	return a.Source.Ranking.ImportanceRank
}

// CollectedAt parses dateTime (zero when missing).
func (a Article) CollectedAt() time.Time { return parseTime(a.DateTime) }

// PublishedAt parses dateTimePub, falling back to dateTime.
func (a Article) PublishedAt() time.Time {
	if t := parseTime(a.DateTimePub); !t.IsZero() {
		return t
	}
	return a.CollectedAt()
}

var timeLayouts = []string{time.RFC3339, "2006-01-02T15:04:05", "2006-01-02 15:04:05", "2006-01-02 15:04:05.999999"}

func parseTime(s string) time.Time {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}
	}
	for _, l := range timeLayouts {
		if t, err := time.Parse(l, s); err == nil {
			return t.UTC()
		}
	}
	return time.Time{}
}

// FormatTm renders t the way recentActivityArticlesUpdatesAfterTm expects (UTC, no zone).
func FormatTm(t time.Time) string { return t.UTC().Format("2006-01-02T15:04:05") }

// StreamQuery is a minuteStreamArticles request.
type StreamQuery struct {
	Langs                    []string // ISO 639-3, at most 5
	IgnoreSourceURIs         []string
	EndSourceRankPercentile  int // 10-100, divisible by 10; 0 = default
	MaxArticles              int // recentActivityArticlesMaxArticleCount (100 = 1 token)
	UpdatesAfter             time.Time
	SkipArticlesWithoutEvent bool
	BodyLen                  int // articleBodyLen; 0 = full body
}

// StreamResult is a minuteStreamArticles response.
type StreamResult struct {
	Articles []Article
	CurrTime time.Time // server time of the response (zero when absent)
}

// SearchQuery is a getArticles request.
type SearchQuery struct {
	Keywords                 []string // OR-ed phrases, at most MaxKeywords
	KeywordLoc               string   // body | title | title,body
	ConceptURIs              []string
	SourceLocationURIs       []string
	Langs                    []string
	IgnoreSourceURIs         []string
	EndSourceRankPercentile  int
	DateStart                time.Time
	SortBy                   string // date | rel | sourceImportance ...
	Count                    int    // up to 100
	SkipArticlesWithoutEvent bool
	BodyLen                  int
}

// SearchResult is a getArticles response.
type SearchResult struct {
	Articles     []Article
	TotalResults int
	Pages        int
}

// Usage is the key's token balance.
type Usage struct {
	AvailableTokens int `json:"availableTokens"`
	UsedTokens      int `json:"usedTokens"`
}

// Remaining is the number of tokens left on the key.
func (u Usage) Remaining() int { return u.AvailableTokens - u.UsedTokens }
