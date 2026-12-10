package ingest

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/newsapi"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
)

// Settings keys.
const (
	keyCursor       = "ingest_cursor"
	keyTokensAvail  = "er_tokens_available"
	keyTokensUsed   = "er_tokens_used"
	keyTokensLeft   = "er_tokens_remaining"
	keyUsageChecked = "er_usage_checked_at"
	keyAlertDay     = "er_token_alert_day"
)

const (
	// activeWindow is how recently a user must have been active for their languages, countries and interests to steer ingestion.
	activeWindow = 3 * 24 * time.Hour
	// maxTargetedQueries caps getArticles calls (1 token each) per targeted run.
	maxTargetedQueries = 8
	// streamRankPercentile keeps the stream to the top 30% of sources by Event Registry ranking.
	streamRankPercentile = 30
	// targetedRankPercentile is wider: niche interests and smaller countries need smaller outlets.
	targetedRankPercentile = 50
	// bodyChars is the articleBodyLen requested; analysis reads ~250 words.
	bodyChars = 3000
)

// Source is the subset of the Event Registry client ingestion needs.
type Source interface {
	MinuteStream(ctx context.Context, q newsapi.StreamQuery) (newsapi.StreamResult, error)
	Search(ctx context.Context, q newsapi.SearchQuery) (newsapi.SearchResult, error)
	Usage(ctx context.Context) (newsapi.Usage, error)
}

// Ingester runs the ingestion jobs.
type Ingester struct {
	Store        *store.Store
	News         Source
	Profiles     *profile.Repo
	Notify       *notify.Notifier
	Log          *slog.Logger
	MaxArticles  int
	Interval     time.Duration
	TokenReserve int
	Now          func() time.Time
}

func (in *Ingester) now() time.Time {
	if in.Now != nil {
		return in.Now().UTC()
	}
	return time.Now().UTC()
}

func (in *Ingester) pool() *pgxpool.Pool { return in.Store.Pool }

// Result summarizes one ingestion run.
type Result struct {
	Calls        int
	Fetched      int
	Prep         PrepStats
	Saved        int
	Stories      int
	NeedAnalysis int
}

func (r *Result) add(o SaveResult, p PrepStats) {
	r.Saved += o.Articles
	r.Stories += o.Stories
	r.NeedAnalysis += o.NeedAnalysis
	r.Prep.In += p.In
	r.Prep.Kept += p.Kept
	r.Prep.Stale += p.Stale
	r.Prep.Denied += p.Denied
	r.Prep.Invalid += p.Invalid
	r.Prep.Dup += p.Dup
}

// Paused reports whether the token guard has stopped ingestion (remaining tokens below the reserve).
func (in *Ingester) Paused(ctx context.Context) bool {
	left, err := strconv.Atoi(in.Store.GetSetting(ctx, keyTokensLeft, ""))
	return err == nil && left < in.TokenReserve
}

// StreamLangs returns "eng" plus the Event Registry codes of active users' languages (most common first, at most 5).
func (in *Ingester) StreamLangs(ctx context.Context) []string {
	out := []string{"eng"}
	langs, err := in.Profiles.ActiveLanguages(ctx, in.now().Add(-activeWindow))
	if err != nil {
		in.Log.Warn("active languages", "err", err)
		return out
	}
	for _, code := range langs {
		l, ok := feed.LanguageByCode(code)
		if !ok || l.ER == "" || slices.Contains(out, l.ER) {
			continue
		}
		if len(out) == 5 {
			break
		}
		out = append(out, l.ER)
	}
	return out
}

// Tick pulls the minute stream once (at most MaxArticles articles; 100 = 1 token).
func (in *Ingester) Tick(ctx context.Context) (Result, error) {
	var res Result
	if in.Paused(ctx) {
		in.Log.Warn("ingest paused: Event Registry tokens below reserve", "reserve", in.TokenReserve)
		return res, nil
	}
	now := in.now()
	after := Cursor(in.Store.GetSetting(ctx, keyCursor, ""), now, in.Interval)
	q := newsapi.StreamQuery{
		Langs: in.StreamLangs(ctx), IgnoreSourceURIs: config.DeniedSources, EndSourceRankPercentile: streamRankPercentile,
		MaxArticles: in.MaxArticles, UpdatesAfter: after, BodyLen: bodyChars,
		// Articles without an event are never shown (they stay unattached), so don't spend tokens on them.
		SkipArticlesWithoutEvent: true,
	}
	sr, err := in.News.MinuteStream(ctx, q)
	res.Calls = 1
	if err != nil {
		return res, fmt.Errorf("minute stream: %w", err)
	}
	res.Fetched = len(sr.Articles)
	rows, prep := Prepare(sr.Articles, now)
	saved, err := in.Save(ctx, rows)
	if err != nil {
		return res, err
	}
	res.add(saved, prep)
	next := NextCursor(sr.Articles, in.MaxArticles, after, sr.CurrTime, now)
	if err := in.Store.SetSetting(ctx, keyCursor, next.Format(time.RFC3339)); err != nil {
		return res, fmt.Errorf("save cursor: %w", err)
	}
	in.Log.Info("ingest tick", "langs", q.Langs, "after", after, "next_cursor", next, "fetched", res.Fetched,
		"kept", prep.Kept, "stale", prep.Stale, "denied", prep.Denied, "stories", saved.Stories, "need_analysis", saved.NeedAnalysis)
	return res, nil
}

// TargetedQuery is one getArticles pull.
type TargetedQuery struct {
	Kind  string // keywords | country
	Label string
	Query newsapi.SearchQuery
}

// TargetedQueries builds the deduplicated getArticles pulls for active users' custom interests and home countries.
func TargetedQueries(keywordSets [][]string, countries []string, now time.Time, limit int) []TargetedQuery {
	since := now.Add(-24 * time.Hour)
	base := newsapi.SearchQuery{
		IgnoreSourceURIs: config.DeniedSources, EndSourceRankPercentile: targetedRankPercentile, DateStart: since,
		SortBy: "date", Count: 100, SkipArticlesWithoutEvent: true, BodyLen: bodyChars,
	}
	var out []TargetedQuery
	seen := map[string]bool{}
	for _, kws := range keywordSets {
		kws = cleanKeywords(kws)
		key := "kw:" + strings.Join(kws, "|")
		if len(kws) == 0 || seen[key] {
			continue
		}
		seen[key] = true
		q := base
		q.Keywords = kws
		out = append(out, TargetedQuery{Kind: "keywords", Label: strings.Join(kws, ", "), Query: q})
	}
	for _, code := range countries {
		c, ok := feed.Countries[code]
		if !ok || seen["c:"+code] {
			continue
		}
		seen["c:"+code] = true
		q := base
		q.SourceLocationURIs = []string{c.URI}
		out = append(out, TargetedQuery{Kind: "country", Label: code, Query: q})
	}
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

func cleanKeywords(kws []string) []string {
	var out []string
	for _, k := range kws {
		k = strings.TrimSpace(k)
		if k != "" && !slices.Contains(out, k) && len(out) < newsapi.MaxKeywords {
			out = append(out, k)
		}
	}
	return out
}

// Targeted runs the custom-interest and country pulls (1 token per query).
func (in *Ingester) Targeted(ctx context.Context) (Result, error) {
	var res Result
	if in.Paused(ctx) {
		in.Log.Warn("targeted ingest paused: Event Registry tokens below reserve", "reserve", in.TokenReserve)
		return res, nil
	}
	now := in.now()
	since := now.Add(-activeWindow)
	sets, err := in.Profiles.ActiveKeywordSets(ctx, since)
	if err != nil {
		return res, fmt.Errorf("keyword sets: %w", err)
	}
	countries, err := in.Profiles.ActiveCountries(ctx, since)
	if err != nil {
		return res, fmt.Errorf("countries: %w", err)
	}
	var firstErr error
	failures := 0
	for _, tq := range TargetedQueries(sets, countries, now, maxTargetedQueries) {
		sr, err := in.News.Search(ctx, tq.Query)
		res.Calls++
		if err != nil {
			in.Log.Warn("targeted pull failed", "kind", tq.Kind, "label", tq.Label, "err", err)
			failures++
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		res.Fetched += len(sr.Articles)
		rows, prep := Prepare(sr.Articles, now)
		saved, err := in.Save(ctx, rows)
		if err != nil {
			return res, err
		}
		res.add(saved, prep)
		in.Log.Info("targeted pull", "kind", tq.Kind, "label", tq.Label, "fetched", len(sr.Articles), "kept", prep.Kept, "stories", saved.Stories)
	}
	if failures > 0 && failures == res.Calls {
		return res, firstErr
	}
	return res, nil
}

// SaveResult summarizes a Save.
type SaveResult struct {
	Articles     int // rows upserted
	Stories      int // stories touched
	NeedAnalysis int // touched stories past the analysis threshold
}

// Save upserts articles, attaches them to stories by event URI and refreshes the touched stories' aggregates.
func (in *Ingester) Save(ctx context.Context, rows []Row) (SaveResult, error) {
	var res SaveResult
	if len(rows) == 0 {
		return res, nil
	}
	tx, err := in.pool().Begin(ctx)
	if err != nil {
		return res, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	b := &pgx.Batch{}
	for _, r := range rows {
		b.Queue(`
			INSERT INTO articles (uri, url, title, body, lang, source_uri, source_title, source_rank, published_at, collected_at, event_uri,
			  concepts, categories, source_country)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,nullif($11,''),$12,$13,$14)
			ON CONFLICT (uri) DO UPDATE SET
			  event_uri      = coalesce(EXCLUDED.event_uri, articles.event_uri),
			  source_rank    = coalesce(EXCLUDED.source_rank, articles.source_rank),
			  source_country = CASE WHEN EXCLUDED.source_country = '' THEN articles.source_country ELSE EXCLUDED.source_country END,
			  title          = EXCLUDED.title,
			  body           = CASE WHEN articles.body = '' THEN EXCLUDED.body ELSE articles.body END`,
			r.URI, r.URL, r.Title, r.Body, r.Lang, r.SourceURI, r.SourceTitle, r.SourceRank, r.PublishedAt, r.CollectedAt,
			r.EventURI, r.Concepts, r.Categories, r.SourceCountry)
	}
	if err := tx.SendBatch(ctx, b).Close(); err != nil {
		return res, fmt.Errorf("upsert articles: %w", err)
	}
	res.Articles = len(rows)

	groups := GroupByEvent(rows)
	if len(groups) == 0 {
		return res, tx.Commit(ctx)
	}
	events := make([]string, 0, len(groups))
	for ev, rs := range groups {
		events = append(events, ev)
		first, last := rs[0].PublishedAt, rs[0].PublishedAt
		for _, r := range rs[1:] {
			first, last = minTime(first, r.PublishedAt), maxTime(last, r.PublishedAt)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO stories (event_uri, first_seen, last_seen) VALUES ($1, $2, least(now(), $3))
			ON CONFLICT (event_uri) DO NOTHING`, ev, first, last); err != nil {
			return res, fmt.Errorf("insert story: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `
		UPDATE articles a SET story_id = s.id FROM stories s
		WHERE a.event_uri = s.event_uri AND s.event_uri = ANY($1) AND a.story_id IS DISTINCT FROM s.id`, events); err != nil {
		return res, fmt.Errorf("attach articles: %w", err)
	}
	statRows, err := tx.Query(ctx, `
		WITH agg AS (
		  SELECT a.story_id, count(*) AS n, count(DISTINCT a.source_uri) AS src,
		         array_agg(DISTINCT a.lang ORDER BY a.lang) AS langs,
		         min(coalesce(a.published_at, a.collected_at)) AS first_pub,
		         max(coalesce(a.published_at, a.collected_at)) AS last_pub,
		         coalesce(min(a.source_rank) FILTER (WHERE a.source_rank > 0), 0) AS best_rank
		  FROM articles a JOIN stories s ON s.id = a.story_id
		  WHERE s.event_uri = ANY($1)
		  GROUP BY a.story_id)
		UPDATE stories s SET article_count = agg.n, source_count = agg.src, langs = agg.langs,
		  first_seen = least(s.first_seen, agg.first_pub), last_seen = least(now(), agg.last_pub)
		FROM agg WHERE s.id = agg.story_id
		RETURNING s.article_count, s.source_count, agg.best_rank, s.analyzed_at IS NOT NULL, s.analyzed_article_count`, events)
	if err != nil {
		return res, fmt.Errorf("story aggregates: %w", err)
	}
	for statRows.Next() {
		var st StoryStats
		if err := statRows.Scan(&st.ArticleCount, &st.SourceCount, &st.BestRank, &st.Analyzed, &st.AnalyzedArticleCount); err != nil {
			statRows.Close()
			return res, err
		}
		res.Stories++
		if NeedsAnalysis(st) {
			res.NeedAnalysis++
		}
	}
	statRows.Close()
	if err := statRows.Err(); err != nil {
		return res, err
	}
	return res, tx.Commit(ctx)
}

// CheckUsage reads the key's token balance, stores it, and alerts (at most daily) when it falls below the reserve.
func (in *Ingester) CheckUsage(ctx context.Context, news Source) (newsapi.Usage, error) {
	if news == nil {
		news = in.News
	}
	u, err := news.Usage(ctx)
	if err != nil {
		return u, fmt.Errorf("event registry usage: %w", err)
	}
	now := in.now()
	for k, v := range map[string]string{
		keyTokensAvail: strconv.Itoa(u.AvailableTokens), keyTokensUsed: strconv.Itoa(u.UsedTokens),
		keyTokensLeft: strconv.Itoa(u.Remaining()), keyUsageChecked: now.Format(time.RFC3339),
	} {
		if err := in.Store.SetSetting(ctx, k, v); err != nil {
			return u, fmt.Errorf("store usage: %w", err)
		}
	}
	if u.Remaining() < in.TokenReserve {
		day := now.Format("2006-01-02")
		if in.Store.GetSetting(ctx, keyAlertDay, "") != day {
			in.Notify.Send(ctx, fmt.Sprintf("Event Registry: осталось %d токенов (резерв %d), загрузка новостей на паузе", u.Remaining(), in.TokenReserve))
			_ = in.Store.SetSetting(ctx, keyAlertDay, day)
		}
	}
	in.Log.Info("event registry usage", "available", u.AvailableTokens, "used", u.UsedTokens, "remaining", u.Remaining())
	return u, nil
}

// TokenStatus returns the stored token balance and when it was checked ("" when never).
func (in *Ingester) TokenStatus(ctx context.Context) (remaining, available string, checkedAt string) {
	return in.Store.GetSetting(ctx, keyTokensLeft, "?"), in.Store.GetSetting(ctx, keyTokensAvail, "?"), in.Store.GetSetting(ctx, keyUsageChecked, "never")
}

// PruneResult summarizes a prune run.
type PruneResult struct{ BodiesCleared, StoriesDeleted, ArticlesDeleted int64 }

// Prune clears article bodies after 14 days, deletes stories older than 30 days that no feed references,
// and deletes articles that never joined a story within 7 days.
func (in *Ingester) Prune(ctx context.Context) (PruneResult, error) {
	var res PruneResult
	tag, err := in.pool().Exec(ctx, `UPDATE articles SET body = '' WHERE body <> '' AND collected_at < now() - interval '14 days'`)
	if err != nil {
		return res, fmt.Errorf("clear bodies: %w", err)
	}
	res.BodiesCleared = tag.RowsAffected()
	tag, err = in.pool().Exec(ctx, `DELETE FROM stories s WHERE s.last_seen < now() - interval '30 days'
		AND NOT EXISTS (SELECT 1 FROM feed_items f WHERE f.story_id = s.id)`)
	if err != nil {
		return res, fmt.Errorf("delete stories: %w", err)
	}
	res.StoriesDeleted = tag.RowsAffected()
	tag, err = in.pool().Exec(ctx, `DELETE FROM articles WHERE story_id IS NULL AND collected_at < now() - interval '7 days'`)
	if err != nil {
		return res, fmt.Errorf("delete unattached articles: %w", err)
	}
	res.ArticlesDeleted = tag.RowsAffected()
	return res, nil
}

func minTime(a, b time.Time) time.Time {
	if b.Before(a) {
		return b
	}
	return a
}

func maxTime(a, b time.Time) time.Time {
	if b.After(a) {
		return b
	}
	return a
}
