package feed

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// MaxSources is the most source links shown per card.
const MaxSources = 4

// maxDwellMs caps one dwell event (10 minutes) so a forgotten tab doesn't count as reading.
const maxDwellMs = 600000

// SourceLink is an original article linked from a card.
type SourceLink struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	Domain string `json:"domain"`
	Lang   string `json:"lang"`
}

// Item is a feed card as the API returns it.
type Item struct {
	ID             int64
	StoryID        int64
	InterestID     *int64
	InterestLabel  *string
	Headline       string
	BottomLine     string
	ForYou         string
	Next           []Next
	WhatChanged    string
	Explainer      string // ExplainerReady | ExplainerPreparing | ExplainerPending
	Priority       string
	Version        int
	CreatedAt      time.Time
	StoryUpdatedAt time.Time
	SourceCount    int
	Sources        []SourceLink
	Reaction       *string
	Saved          bool
	Seen           bool
}

// States of a story's explainer (docs/API.md).
const (
	ExplainerReady     = "ready"
	ExplainerPreparing = "preparing"
	ExplainerPending   = "pending"
)

// ExplainRequestTTL is how long an explain request counts as in progress. A failed run leaves its request in place,
// so readers waiting on a story that can't be explained ask again at most this often.
const ExplainRequestTTL = 10 * time.Minute

// Requested reports whether a request made at t is still in progress.
func Requested(t *time.Time, now time.Time) bool { return t != nil && now.Sub(*t) < ExplainRequestTTL }

// ExplainerState is the state of a story's explainer.
func ExplainerState(explained bool, requestedAt *time.Time, now time.Time) string {
	switch {
	case explained:
		return ExplainerReady
	case Requested(requestedAt, now):
		return ExplainerPreparing
	}
	return ExplainerPending
}

// Card is the part of a reader's card the explainer endpoint needs.
type Card struct {
	ID                 int64
	StoryID            int64
	Headline           string
	SourceCount        int // distinct outlets covering the story
	ExplainRequestedAt *time.Time
}

// Card returns one of the user's visible cards, or store.ErrNotFound.
func (r *Repo) Card(ctx context.Context, userID string, itemID int64) (Card, error) {
	c := Card{ID: itemID}
	err := r.Pool.QueryRow(ctx, `SELECT f.story_id, f.headline, s.source_count, s.explain_requested_at FROM feed_items f
		JOIN stories s ON s.id = f.story_id WHERE f.id = $1 AND f.user_id = $2 AND NOT f.hidden`, itemID, userID).
		Scan(&c.StoryID, &c.Headline, &c.SourceCount, &c.ExplainRequestedAt)
	return c, store.NoRows(err)
}

// StoryCard is a reader's newest visible card for a story.
type StoryCard struct {
	ItemID   int64
	Headline string
}

// StoryCards returns the user's newest visible card for each of the stories that has one.
func (r *Repo) StoryCards(ctx context.Context, userID string, storyIDs []int64) (map[int64]StoryCard, error) {
	rows, err := r.Pool.Query(ctx, `SELECT DISTINCT ON (story_id) story_id, id, headline FROM feed_items
		WHERE user_id = $1 AND story_id = ANY($2) AND NOT hidden ORDER BY story_id, version DESC`, userID, storyIDs)
	if err != nil {
		return nil, fmt.Errorf("story cards: %w", err)
	}
	defer rows.Close()
	out := map[int64]StoryCard{}
	for rows.Next() {
		var id int64
		var c StoryCard
		if err := rows.Scan(&id, &c.ItemID, &c.Headline); err != nil {
			return nil, err
		}
		out[id] = c
	}
	return out, rows.Err()
}

// SourcesByArticles returns the links of the given articles, in their order.
func (r *Repo) SourcesByArticles(ctx context.Context, ids []int64) ([]SourceLink, error) {
	rows, err := r.Pool.Query(ctx, `SELECT a.source_title, a.url, a.source_uri, a.lang FROM unnest($1::bigint[]) WITH ORDINALITY x(id, n)
		JOIN articles a ON a.id = x.id ORDER BY x.n`, ids)
	if err != nil {
		return nil, fmt.Errorf("explainer sources: %w", err)
	}
	defer rows.Close()
	out := []SourceLink{}
	for rows.Next() {
		var s SourceLink
		var srcURI string
		if err := rows.Scan(&s.Name, &s.URL, &srcURI, &s.Lang); err != nil {
			return nil, err
		}
		out = append(out, link(s, srcURI))
	}
	return out, rows.Err()
}

// link fills a source's domain and name from its URL or source URI.
func link(s SourceLink, srcURI string) SourceLink {
	s.Domain = textutil.Domain(s.URL)
	if s.Domain == "" {
		s.Domain = srcURI
	}
	if s.Name == "" {
		s.Name = s.Domain
	}
	return s
}

// Cursor is a position in a newest-first feed.
type Cursor struct {
	CreatedAt time.Time
	ID        int64
}

// Encode renders an opaque cursor.
func (c Cursor) Encode() string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(c.CreatedAt.UnixMicro(), 10) + ":" + strconv.FormatInt(c.ID, 10)))
}

// DecodeCursor parses an opaque cursor.
func DecodeCursor(s string) (Cursor, error) {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return Cursor{}, fmt.Errorf("bad cursor: %w", err)
	}
	ts, id, ok := strings.Cut(string(b), ":")
	if !ok {
		return Cursor{}, errors.New("bad cursor")
	}
	us, err1 := strconv.ParseInt(ts, 10, 64)
	n, err2 := strconv.ParseInt(id, 10, 64)
	if err1 != nil || err2 != nil {
		return Cursor{}, errors.New("bad cursor")
	}
	return Cursor{CreatedAt: time.UnixMicro(us).UTC(), ID: n}, nil
}

// Repo runs feed reads and feedback writes.
type Repo struct {
	Pool *pgxpool.Pool
}

// ListQuery selects a page of a user's feed.
type ListQuery struct {
	UserID     string
	Saved      bool  // interest=saved
	InterestID int64 // >0: one interest
	Before     *Cursor
	Limit      int
	Lang       string // the user's content language (ISO 639-1): labels and source ordering
}

// List returns a newest-first page of non-hidden cards and the cursor of the next page.
func (r *Repo) List(ctx context.Context, q ListQuery) ([]Item, *Cursor, error) {
	limit := min(max(q.Limit, 1), 50)
	var beforeAt *time.Time
	var beforeID int64
	if q.Before != nil {
		beforeAt, beforeID = &q.Before.CreatedAt, q.Before.ID
	}
	now := time.Now()
	rows, err := r.Pool.Query(ctx, `
		-- A card written by a worker that predates migration 00004 has only body/focus.
		SELECT f.id, f.story_id, f.interest_id, i.kind, i.topic_key, i.label, f.headline,
		  coalesce(nullif(f.bottom_line, ''), f.body), coalesce(nullif(f.for_you, ''), f.focus), f.next,
		  coalesce(f.what_changed, ''), f.priority, f.version, f.created_at, s.last_seen, s.source_count, f.reaction, f.saved, f.seen_at IS NOT NULL,
		  EXISTS (SELECT 1 FROM story_explainers x WHERE x.story_id = s.id), s.explain_requested_at
		FROM feed_items f
		JOIN stories s ON s.id = f.story_id
		LEFT JOIN interests i ON i.id = f.interest_id
		WHERE f.user_id = $1 AND NOT f.hidden
		  AND (NOT $2::bool OR f.saved)
		  AND ($3::bigint = 0 OR f.interest_id = $3)
		  AND ($4::timestamptz IS NULL OR (f.created_at, f.id) < ($4, $5))
		ORDER BY f.created_at DESC, f.id DESC
		LIMIT $6`, q.UserID, q.Saved, q.InterestID, beforeAt, beforeID, limit+1)
	if err != nil {
		return nil, nil, fmt.Errorf("list feed: %w", err)
	}
	var items []Item
	for rows.Next() {
		var it Item
		var kind, topicKey, label *string
		var explained bool
		var requestedAt *time.Time
		if err := rows.Scan(&it.ID, &it.StoryID, &it.InterestID, &kind, &topicKey, &label, &it.Headline, &it.BottomLine, &it.ForYou,
			&it.Next, &it.WhatChanged, &it.Priority, &it.Version, &it.CreatedAt, &it.StoryUpdatedAt, &it.SourceCount, &it.Reaction,
			&it.Saved, &it.Seen, &explained, &requestedAt); err != nil {
			rows.Close()
			return nil, nil, err
		}
		it.Explainer = ExplainerState(explained, requestedAt, now)
		if label != nil {
			l := InterestLabel(deref(kind), deref(topicKey), *label, q.Lang)
			it.InterestLabel = &l
		}
		it.CreatedAt, it.StoryUpdatedAt = it.CreatedAt.UTC(), it.StoryUpdatedAt.UTC()
		items = append(items, it)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	var next *Cursor
	if len(items) > limit {
		items = items[:limit]
		last := items[len(items)-1]
		next = &Cursor{CreatedAt: last.CreatedAt, ID: last.ID}
	}
	if err := r.attachSources(ctx, items, q.Lang); err != nil {
		return nil, nil, err
	}
	return items, next, nil
}

// InterestLabel is what the user sees for an interest: catalog topics in their language, custom labels as typed.
func InterestLabel(kind, topicKey, label, lang string) string {
	if kind == "topic" {
		if t, ok := TopicByKey(topicKey); ok {
			return t.Label.In(lang)
		}
	}
	return label
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// attachSources adds up to MaxSources distinct sources per card: the user's language first, then English,
// then the best-ranked sources.
func (r *Repo) attachSources(ctx context.Context, items []Item, lang string) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]int64, 0, len(items))
	for _, it := range items {
		ids = append(ids, it.StoryID)
	}
	l, _ := LanguageByCode(lang)
	rows, err := r.Pool.Query(ctx, `
		SELECT story_id, source_title, url, source_uri, lang FROM (
		  SELECT DISTINCT ON (a.story_id, a.source_uri) a.story_id, a.source_title, a.url, a.source_uri, a.lang, a.source_rank, a.published_at
		  FROM articles a WHERE a.story_id = ANY($1)
		  ORDER BY a.story_id, a.source_uri, (a.lang = $2) DESC, a.published_at DESC NULLS LAST
		) x
		ORDER BY story_id, (lang = $2) DESC, (lang = 'eng') DESC, source_rank NULLS LAST, published_at DESC NULLS LAST`, ids, l.ER)
	if err != nil {
		return fmt.Errorf("feed sources: %w", err)
	}
	defer rows.Close()
	by := map[int64][]SourceLink{}
	for rows.Next() {
		var storyID int64
		var s SourceLink
		var srcURI string
		if err := rows.Scan(&storyID, &s.Name, &s.URL, &srcURI, &s.Lang); err != nil {
			return err
		}
		if len(by[storyID]) >= MaxSources {
			continue
		}
		by[storyID] = append(by[storyID], link(s, srcURI))
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range items {
		items[i].Sources = by[items[i].StoryID]
		if items[i].Sources == nil {
			items[i].Sources = []SourceLink{}
		}
	}
	return nil
}

// Counts returns how many cards were created after since (nil = 0) and the unseen counts per interest plus "all".
func (r *Repo) Counts(ctx context.Context, userID string, since *time.Time) (int, map[string]int, error) {
	newCount := 0
	if since != nil {
		if err := r.Pool.QueryRow(ctx, `SELECT count(*) FROM feed_items WHERE user_id = $1 AND NOT hidden AND created_at > $2`,
			userID, *since).Scan(&newCount); err != nil {
			return 0, nil, fmt.Errorf("new count: %w", err)
		}
	}
	rows, err := r.Pool.Query(ctx, `SELECT interest_id, count(*) FROM feed_items
		WHERE user_id = $1 AND NOT hidden AND seen_at IS NULL GROUP BY interest_id`, userID)
	if err != nil {
		return 0, nil, fmt.Errorf("unread counts: %w", err)
	}
	defer rows.Close()
	unread := map[string]int{"all": 0}
	for rows.Next() {
		var id *int64
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return 0, nil, err
		}
		unread["all"] += n
		if id != nil {
			unread[strconv.FormatInt(*id, 10)] = n
		}
	}
	return newCount, unread, rows.Err()
}

// Event is one implicit signal from the client.
type Event struct {
	ItemID  int64
	Kind    string // impression | open | dwell | click
	ValueMs int
	URL     string
}

// RecordEvents applies implicit signals. Events for items the user doesn't own are ignored.
// Only first impressions and first opens are logged; opens and long dwells feed the affinities.
func (r *Repo) RecordEvents(ctx context.Context, userID string, events []Event) error {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	for _, e := range events {
		var storyID int64
		var err error
		switch e.Kind {
		case "impression":
			err = tx.QueryRow(ctx, `UPDATE feed_items SET seen_at = now() WHERE id = $1 AND user_id = $2 AND seen_at IS NULL
				RETURNING story_id`, e.ItemID, userID).Scan(&storyID)
			if err == nil {
				err = logEvent(ctx, tx, userID, e.ItemID, storyID, "impression", "", nil, "")
			}
		case "open":
			err = tx.QueryRow(ctx, `UPDATE feed_items SET opened_at = now(), seen_at = coalesce(seen_at, now())
				WHERE id = $1 AND user_id = $2 AND opened_at IS NULL RETURNING story_id`, e.ItemID, userID).Scan(&storyID)
			if err == nil {
				err = logAndLearn(ctx, tx, userID, e.ItemID, storyID, "open")
			}
		case "dwell":
			v := min(max(e.ValueMs, 0), maxDwellMs)
			if v == 0 {
				continue
			}
			var before, after int
			err = tx.QueryRow(ctx, `UPDATE feed_items SET dwell_ms = dwell_ms + $3 WHERE id = $1 AND user_id = $2
				RETURNING story_id, dwell_ms - $3, dwell_ms`, e.ItemID, userID, v).Scan(&storyID, &before, &after)
			if err == nil {
				if err = logEvent(ctx, tx, userID, e.ItemID, storyID, "dwell", "", &v, ""); err == nil &&
					before < DwellThresholdMs && after >= DwellThresholdMs {
					err = learn(ctx, tx, userID, storyID, "dwell")
				}
			}
		case "click":
			err = tx.QueryRow(ctx, `SELECT story_id FROM feed_items WHERE id = $1 AND user_id = $2`, e.ItemID, userID).Scan(&storyID)
			if err == nil {
				err = logEvent(ctx, tx, userID, e.ItemID, storyID, "click", "", nil, truncate(e.URL, 500))
			}
		default:
			continue
		}
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("event %s: %w", e.Kind, err)
		}
	}
	return tx.Commit(ctx)
}

// React sets or clears the user's reaction on a card and updates the affinities (undoing the old reaction).
// It returns store.ErrNotFound for cards the user doesn't own.
func (r *Repo) React(ctx context.Context, userID string, itemID int64, reaction, reason string) error {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var storyID int64
	var old *string
	if err := tx.QueryRow(ctx, `SELECT story_id, reaction FROM feed_items WHERE id = $1 AND user_id = $2 FOR UPDATE`, itemID, userID).
		Scan(&storyID, &old); err != nil {
		return store.NoRows(err)
	}
	oldR := deref(old)
	if oldR == reaction && reaction != "dislike" {
		return tx.Commit(ctx)
	}
	dims, err := storyDims(ctx, tx, storyID)
	if err != nil {
		return err
	}
	deltas := map[Dim]float64{}
	if oldR != "" {
		oldReason := ""
		if oldR == "dislike" {
			_ = tx.QueryRow(ctx, `SELECT coalesce(reason,'') FROM feedback_events WHERE user_id = $1 AND item_id = $2 AND kind = 'dislike'
				ORDER BY created_at DESC, id DESC LIMIT 1`, userID, itemID).Scan(&oldReason)
		}
		deltas = Merge(deltas, Negate(Deltas(oldR, oldReason, dims)))
	}
	kind := reaction
	if reaction == "" {
		kind = "unreact"
	} else {
		deltas = Merge(deltas, Deltas(reaction, reason, dims))
	}
	if _, err := tx.Exec(ctx, `UPDATE feed_items SET reaction = nullif($3,'') WHERE id = $1 AND user_id = $2`, itemID, userID, reaction); err != nil {
		return fmt.Errorf("set reaction: %w", err)
	}
	if err := logEvent(ctx, tx, userID, itemID, storyID, kind, reason, nil, ""); err != nil {
		return err
	}
	if err := ApplyDeltas(ctx, tx, userID, deltas); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// SetSaved saves or unsaves a card.
func (r *Repo) SetSaved(ctx context.Context, userID string, itemID int64, saved bool) error {
	return r.toggle(ctx, userID, itemID, `UPDATE feed_items SET saved = $3 WHERE id = $1 AND user_id = $2 AND saved <> $3 RETURNING story_id`,
		saved, map[bool]string{true: "save", false: "unsave"}[saved])
}

// Hide hides a card from the feed.
func (r *Repo) Hide(ctx context.Context, userID string, itemID int64) error {
	return r.toggle(ctx, userID, itemID, `UPDATE feed_items SET hidden = $3 WHERE id = $1 AND user_id = $2 AND hidden <> $3 RETURNING story_id`,
		true, "hide")
}

func (r *Repo) toggle(ctx context.Context, userID string, itemID int64, sql string, v bool, kind string) error {
	tx, err := r.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var storyID int64
	err = tx.QueryRow(ctx, sql, itemID, userID, v).Scan(&storyID)
	if errors.Is(err, pgx.ErrNoRows) {
		// Unchanged or not the user's: tell them apart.
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM feed_items WHERE id = $1 AND user_id = $2)`, itemID, userID).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return store.ErrNotFound
		}
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s: %w", kind, err)
	}
	signal := kind
	if kind == "unsave" {
		signal = "save"
	}
	dims, err := storyDims(ctx, tx, storyID)
	if err != nil {
		return err
	}
	deltas := Deltas(signal, "", dims)
	if kind == "unsave" {
		deltas = Negate(deltas)
	}
	if err := logEvent(ctx, tx, userID, itemID, storyID, kind, "", nil, ""); err != nil {
		return err
	}
	if err := ApplyDeltas(ctx, tx, userID, deltas); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Tune stores the user's free-text tuning request.
func (r *Repo) Tune(ctx context.Context, userID, text string) error {
	_, err := r.Pool.Exec(ctx, `INSERT INTO feedback_events (user_id, kind, text) VALUES ($1, 'tune', $2)`, userID, text)
	return err
}

func storyDims(ctx context.Context, q Querier, storyID int64) (StoryDims, error) {
	var d StoryDims
	err := q.QueryRow(ctx, `SELECT s.topics, s.entities, s.countries,
		  coalesce((SELECT a.source_uri FROM articles a WHERE a.story_id = s.id ORDER BY a.source_rank NULLS LAST, a.id LIMIT 1), '')
		FROM stories s WHERE s.id = $1`, storyID).Scan(&d.Topics, &d.Entities, &d.Countries, &d.Source)
	if err != nil {
		return d, fmt.Errorf("story dims: %w", store.NoRows(err))
	}
	return d, nil
}

func logEvent(ctx context.Context, q Querier, userID string, itemID, storyID int64, kind, reason string, value *int, text string) error {
	_, err := q.Exec(ctx, `INSERT INTO feedback_events (user_id, item_id, story_id, kind, reason, value, text)
		VALUES ($1, $2, $3, $4, nullif($5,''), $6, nullif($7,''))`, userID, itemID, storyID, kind, reason, value, text)
	if err != nil {
		return fmt.Errorf("log %s: %w", kind, err)
	}
	return nil
}

// logAndLearn logs a signal and applies its deltas on the story's dimensions.
func logAndLearn(ctx context.Context, q Querier, userID string, itemID, storyID int64, signal string) error {
	if err := logEvent(ctx, q, userID, itemID, storyID, signal, "", nil, ""); err != nil {
		return err
	}
	return learn(ctx, q, userID, storyID, signal)
}

// learn applies a signal's deltas on the story's dimensions.
func learn(ctx context.Context, q Querier, userID string, storyID int64, signal string) error {
	dims, err := storyDims(ctx, q, storyID)
	if err != nil {
		return err
	}
	return ApplyDeltas(ctx, q, userID, Deltas(signal, "", dims))
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}
