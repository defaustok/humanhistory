package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// Event is a Wikipedia Current Events item.
type Event struct {
	ID         int64
	Position   int
	Section    string
	Topic      string
	TopicPath  []string
	Text       string
	WikiTitles []string
	CitedURLs  []string
}

// Document is a fetched text (Wikipedia revision excerpt, publisher page, archive snapshot).
type Document struct {
	ID          int64
	Ref         string // local key used to link stories before IDs exist
	Kind        string
	URL         string
	Title       string
	Domain      string
	FetchStatus string
	WordCount   int
	Body        string
	Licence     string
	RevID       int64
	Meta        map[string]any
}

// Signal is a non-document, aggregate signal.
type Signal struct {
	Kind    string
	Rank    int
	Payload any
}

// Coverage aggregates attention/breadth signals for a story.
type Coverage struct {
	GDELTArticles   int      `json:"gdelt_articles,omitempty"`
	GDELTDomains    int      `json:"gdelt_domains,omitempty"`
	WeightedDomains float64  `json:"weighted_domains,omitempty"`
	WireDomains     int      `json:"wire_domains,omitempty"`
	MajorDomains    int      `json:"major_domains,omitempty"`
	Countries       int      `json:"countries,omitempty"`
	Tone            float64  `json:"tone,omitempty"`
	Pageviews       int      `json:"pageviews,omitempty"`
	PageviewSpike   float64  `json:"pageview_spike,omitempty"`
	HNPoints        int      `json:"hn_points,omitempty"`
	SampleURLs      []string `json:"sample_urls,omitempty"`
}

// Brief is Haiku's per-story summary.
type Brief struct {
	Summary      string   `json:"summary"`
	KeyFacts     []string `json:"key_facts"`
	Category     string   `json:"category"`
	Significance int      `json:"significance"`
	Contested    string   `json:"contested"`
}

// Story is a cluster of events/documents for a day.
type Story struct {
	ID          int64
	Key         string
	Label       string
	Section     string
	Origin      string
	EventIDs    []int64
	DocumentIDs []int64
	WikiTitles  []string
	Coverage    Coverage
	Brief       *Brief
	Score       float64
	Rank        int

	// Insert-time links (resolved to IDs inside ReplaceCollection).
	EventPositions []int
	DocRefs        []string
}

// Collection is everything gathered for one day, written atomically.
type Collection struct {
	Events    []Event
	Documents []Document
	Signals   []Signal
	Stories   []Story
}

// ReplaceCollection atomically replaces all gathered data for a day.
func (s *Store) ReplaceCollection(ctx context.Context, d time.Time, c Collection) error {
	return pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM stories WHERE day=$1`,
			`DELETE FROM events WHERE day=$1`,
			`DELETE FROM documents WHERE day=$1`,
			`DELETE FROM signals WHERE day=$1 AND kind <> 'pageviews_top'`,
		} {
			if _, err := tx.Exec(ctx, q, d); err != nil {
				return err
			}
		}
		evID := map[int]int64{}
		for _, e := range c.Events {
			var id int64
			if err := tx.QueryRow(ctx, `INSERT INTO events (day, position, section, topic, topic_path, text, wiki_titles, cited_urls)
				VALUES ($1,$2,$3,nullif($4,''),$5,$6,$7,$8) RETURNING id`,
				d, e.Position, e.Section, e.Topic, nz(e.TopicPath), e.Text, nz(e.WikiTitles), nz(e.CitedURLs)).Scan(&id); err != nil {
				return err
			}
			evID[e.Position] = id
		}
		docID := map[string]int64{}
		for _, doc := range c.Documents {
			meta, _ := json.Marshal(orEmpty(doc.Meta))
			var id int64
			err := tx.QueryRow(ctx, `INSERT INTO documents (day, kind, url, url_hash, title, domain, fetch_status, word_count, body, licence, revid, meta)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,nullif($11,0),$12)
				ON CONFLICT (day, url_hash) DO UPDATE SET title=EXCLUDED.title RETURNING id`,
				d, doc.Kind, doc.URL, URLHash(doc.URL), doc.Title, doc.Domain, doc.FetchStatus, doc.WordCount,
				doc.Body, doc.Licence, doc.RevID, meta).Scan(&id)
			if err != nil {
				return err
			}
			docID[doc.Ref] = id
		}
		for _, sg := range c.Signals {
			p, _ := json.Marshal(sg.Payload)
			if _, err := tx.Exec(ctx, `INSERT INTO signals (day, kind, rank, payload) VALUES ($1,$2,$3,$4)`, d, sg.Kind, sg.Rank, p); err != nil {
				return err
			}
		}
		for _, st := range c.Stories {
			var evs, docs []int64
			for _, p := range st.EventPositions {
				if id, ok := evID[p]; ok {
					evs = append(evs, id)
				}
			}
			seen := map[int64]bool{}
			for _, r := range st.DocRefs {
				if id, ok := docID[r]; ok && !seen[id] {
					seen[id] = true
					docs = append(docs, id)
				}
			}
			cov, _ := json.Marshal(st.Coverage)
			if _, err := tx.Exec(ctx, `INSERT INTO stories (day, key, label, section, origin, event_ids, document_ids, wiki_titles, coverage, score)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
				d, st.Key, st.Label, st.Section, st.Origin, nz64(evs), nz64(docs), nz(st.WikiTitles), cov, st.Score); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `UPDATE days SET status='collected', collected_at=now(), last_error=NULL, updated_at=now() WHERE day=$1`, d)
		return err
	})
}

// DayData is everything loaded back for analysis.
type DayData struct {
	Events    map[int64]Event
	Documents map[int64]Document
	Stories   []Story
	Signals   map[string][]json.RawMessage
}

// LoadDayData loads events, documents, stories and signals for a day.
func (s *Store) LoadDayData(ctx context.Context, d time.Time) (DayData, error) {
	out := DayData{Events: map[int64]Event{}, Documents: map[int64]Document{}, Signals: map[string][]json.RawMessage{}}
	rows, err := s.Pool.Query(ctx, `SELECT id, position, section, coalesce(topic,''), topic_path, text, wiki_titles, cited_urls FROM events WHERE day=$1 ORDER BY position`, d)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var e Event
		if err := rows.Scan(&e.ID, &e.Position, &e.Section, &e.Topic, &e.TopicPath, &e.Text, &e.WikiTitles, &e.CitedURLs); err != nil {
			rows.Close()
			return out, err
		}
		out.Events[e.ID] = e
	}
	rows.Close()
	rows, err = s.Pool.Query(ctx, `SELECT id, kind, url, coalesce(title,''), coalesce(domain,''), fetch_status, coalesce(word_count,0), coalesce(body,''), coalesce(licence,''), coalesce(revid,0), meta FROM documents WHERE day=$1`, d)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var doc Document
		var meta []byte
		if err := rows.Scan(&doc.ID, &doc.Kind, &doc.URL, &doc.Title, &doc.Domain, &doc.FetchStatus, &doc.WordCount, &doc.Body, &doc.Licence, &doc.RevID, &meta); err != nil {
			rows.Close()
			return out, err
		}
		_ = json.Unmarshal(meta, &doc.Meta)
		out.Documents[doc.ID] = doc
	}
	rows.Close()
	rows, err = s.Pool.Query(ctx, `SELECT id, key, label, coalesce(section,''), origin, event_ids, document_ids, wiki_titles, coverage, brief, coalesce(score,0), coalesce(rank,0) FROM stories WHERE day=$1 ORDER BY coalesce(rank, 100000), score DESC NULLS LAST, id`, d)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var st Story
		var cov, brief []byte
		if err := rows.Scan(&st.ID, &st.Key, &st.Label, &st.Section, &st.Origin, &st.EventIDs, &st.DocumentIDs, &st.WikiTitles, &cov, &brief, &st.Score, &st.Rank); err != nil {
			rows.Close()
			return out, err
		}
		_ = json.Unmarshal(cov, &st.Coverage)
		if len(brief) > 0 && string(brief) != "null" {
			var b Brief
			if json.Unmarshal(brief, &b) == nil {
				st.Brief = &b
			}
		}
		out.Stories = append(out.Stories, st)
	}
	rows.Close()
	rows, err = s.Pool.Query(ctx, `SELECT kind, payload FROM signals WHERE day=$1 ORDER BY kind, rank`, d)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var p []byte
		if err := rows.Scan(&k, &p); err != nil {
			return out, err
		}
		out.Signals[k] = append(out.Signals[k], json.RawMessage(p))
	}
	return out, rows.Err()
}

// SaveBriefs stores Haiku briefs per story ID.
func (s *Store) SaveBriefs(ctx context.Context, briefs map[int64]Brief) error {
	b := &pgx.Batch{}
	for id, br := range briefs {
		j, _ := json.Marshal(br)
		b.Queue(`UPDATE stories SET brief=$2 WHERE id=$1`, id, j)
	}
	return s.Pool.SendBatch(ctx, b).Close()
}

// RankUpdate is a story's final score and rank.
type RankUpdate struct {
	ID    int64
	Score float64
	Rank  int
}

// SaveRanking stores final scores/ranks.
func (s *Store) SaveRanking(ctx context.Context, ups []RankUpdate) error {
	b := &pgx.Batch{}
	for _, u := range ups {
		b.Queue(`UPDATE stories SET score=$2, rank=$3 WHERE id=$1`, u.ID, u.Score, u.Rank)
	}
	return s.Pool.SendBatch(ctx, b).Close()
}

// RecentLabels returns up to perDay top story labels for each of the n days before d.
func (s *Store) RecentLabels(ctx context.Context, d time.Time, n, perDay int) (map[time.Time][]string, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT day, label FROM (
		  SELECT day, label, row_number() OVER (PARTITION BY day ORDER BY coalesce(rank,100000), score DESC NULLS LAST) AS rn
		  FROM stories WHERE day >= $1::date - $2::int AND day < $1::date) t
		WHERE rn <= $3 ORDER BY day, rn`, d, n, perDay)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[time.Time][]string{}
	for rows.Next() {
		var dd time.Time
		var l string
		if err := rows.Scan(&dd, &l); err != nil {
			return nil, err
		}
		out[dd.UTC()] = append(out[dd.UTC()], l)
	}
	return out, rows.Err()
}

// GetPageviewsTop returns the cached top-pageviews payload for a day.
func (s *Store) GetPageviewsTop(ctx context.Context, d time.Time) (json.RawMessage, bool, error) {
	var p []byte
	err := s.Pool.QueryRow(ctx, `SELECT payload FROM signals WHERE day=$1 AND kind='pageviews_top' LIMIT 1`, d).Scan(&p)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	return p, err == nil, err
}

// PutPageviewsTop caches the top-pageviews payload for a day.
func (s *Store) PutPageviewsTop(ctx context.Context, d time.Time, payload any) error {
	p, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM signals WHERE day=$1 AND kind='pageviews_top'`, d); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO signals (day, kind, rank, payload) VALUES ($1,'pageviews_top',0,$2)`, d, p)
		return err
	})
}

func nz(v []string) []string {
	if v == nil {
		return []string{}
	}
	return v
}

func nz64(v []int64) []int64 {
	if v == nil {
		return []int64{}
	}
	return v
}

func orEmpty(m map[string]any) map[string]any {
	if m == nil {
		return map[string]any{}
	}
	return m
}

// ResearchSource is a page the web research step cited or fetched (backend only, never shown).
type ResearchSource struct {
	URL, Title, Domain string
}

// AddResearchSources records research sources for a day as documents of kind "research".
func (s *Store) AddResearchSources(ctx context.Context, d time.Time, srcs []ResearchSource) error {
	for _, src := range srcs {
		if _, err := s.Pool.Exec(ctx, `INSERT INTO documents (day, kind, url, url_hash, title, domain, fetch_status)
			VALUES ($1,'research',$2,$3,$4,$5,'ok') ON CONFLICT (day, url_hash) DO NOTHING`,
			d, src.URL, URLHash(src.URL), src.Title, src.Domain); err != nil {
			return err
		}
	}
	return nil
}
