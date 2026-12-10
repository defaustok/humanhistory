package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/analyze"
	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/jobs"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/store"
)

func runAdmin(ctx context.Context, log *slog.Logger, args []string) error {
	if len(args) == 0 {
		fmt.Fprint(os.Stderr, usage)
		return nil
	}
	fs := flag.NewFlagSet("admin "+args[0], flag.ExitOnError)
	email := fs.String("email", "", "user email")
	limit := fs.Int("limit", 12, "cards to print")
	_ = fs.Parse(args[1:])
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		d := newDeps(cfg, st, log)
		switch args[0] {
		case "status":
			return adminStatus(ctx, cfg, d)
		case "usage":
			return adminUsage(ctx, cfg, d)
		case "ingest-now":
			return adminIngest(ctx, cfg, d)
		case "analyze-now":
			if err := cfg.RequireAI(); err != nil {
				return err
			}
			return adminAnalyze(ctx, d)
		case "curate":
			if err := cfg.RequireAI(); err != nil {
				return err
			}
			userID, err := userByEmail(ctx, d, *email)
			if err != nil {
				return err
			}
			res, err := d.Curator.Curate(ctx, userID)
			if err != nil {
				return err
			}
			fmt.Printf("curated: %d stories in window, %d candidates, %d picks, %d cards written\n",
				res.Stories, res.Candidates, res.Picks, res.Written)
			return printFeed(ctx, d, userID, *limit)
		case "feed":
			userID, err := userByEmail(ctx, d, *email)
			if err != nil {
				return err
			}
			return printFeed(ctx, d, userID, *limit)
		default:
			fmt.Fprint(os.Stderr, usage)
			return nil
		}
	})
}

func userByEmail(ctx context.Context, d *jobs.Deps, email string) (string, error) {
	if email == "" {
		return "", errors.New("--email is required")
	}
	u, err := d.Profiles.UserByEmail(ctx, email)
	if err != nil {
		return "", fmt.Errorf("user %s: %w", email, err)
	}
	return u.ID, nil
}

func adminStatus(ctx context.Context, cfg config.Config, d *jobs.Deps) error {
	pool := d.Store.Pool
	var articles, stories, analyzed, pending, users, onboarded, items int
	if err := pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM articles), (SELECT count(*) FROM stories),
		(SELECT count(*) FROM stories WHERE analysis IS NOT NULL),
		(SELECT count(*) FROM users), (SELECT count(*) FROM profiles WHERE onboarded_at IS NOT NULL),
		(SELECT count(*) FROM feed_items)`).Scan(&articles, &stories, &analyzed, &users, &onboarded, &items); err != nil {
		return err
	}
	in, err := d.Analyzer.Pending(ctx, 1000)
	if err != nil {
		return err
	}
	pending = len(in)
	fmt.Printf("content: %d articles, %d stories (%d analyzed, %d waiting for analysis)\n", articles, stories, analyzed, pending)
	fmt.Printf("users: %d (%d onboarded), %d feed cards\n", users, onboarded, items)
	fmt.Printf("ingest: active=%v (INGEST_ENABLED=%v, key set=%v), cursor=%s, paused=%v\n", cfg.IngestActive(), cfg.IngestEnabled,
		cfg.NewsAPIKey != "", d.Store.GetSetting(ctx, "ingest_cursor", "none"), d.Ingester.Paused(ctx))
	left, avail, checked := d.Ingester.TokenStatus(ctx)
	fmt.Printf("event registry tokens: %s left of %s (checked %s, reserve %d)\n", left, avail, checked, cfg.ERTokenReserve)
	if err := printSpend(ctx, d); err != nil {
		return err
	}
	rows, err := pool.Query(ctx, `SELECT kind, state, count(*) FROM river_job
		WHERE state NOT IN ('completed', 'cancelled', 'discarded') OR finalized_at > now() - interval '1 day'
		GROUP BY kind, state ORDER BY kind, state`)
	if err != nil {
		return err
	}
	defer rows.Close()
	fmt.Println("jobs (active, or finished in the last day):")
	for rows.Next() {
		var kind, state string
		var n int
		if err := rows.Scan(&kind, &state, &n); err != nil {
			return err
		}
		fmt.Printf("  %-18s %-10s %d\n", kind, state, n)
	}
	return rows.Err()
}

func printSpend(ctx context.Context, d *jobs.Deps) error {
	now := time.Now()
	b, err := d.Gov.Status(ctx, now)
	if err != nil {
		return err
	}
	today, err := d.Store.SpendSince(ctx, llm.DayStart(now))
	if err != nil {
		return err
	}
	fmt.Printf("ai spend: $%.4f today, $%.4f of $%.0f this month\n", today, b.Spent, b.Cap)
	return nil
}

func adminUsage(ctx context.Context, cfg config.Config, d *jobs.Deps) error {
	if cfg.NewsAPIKey != "" {
		u, err := d.Ingester.CheckUsage(ctx, nil)
		if err != nil {
			return err
		}
		fmt.Printf("event registry: %d used of %d, %d left (reserve %d)\n", u.UsedTokens, u.AvailableTokens, u.Remaining(), cfg.ERTokenReserve)
	} else {
		fmt.Println("event registry: NEWSAPI_AI_KEY not set")
	}
	return printSpend(ctx, d)
}

func adminIngest(ctx context.Context, cfg config.Config, d *jobs.Deps) error {
	if cfg.NewsAPIKey == "" {
		return errors.New("NEWSAPI_AI_KEY is required")
	}
	before, err := d.Ingester.CheckUsage(ctx, nil)
	if err != nil {
		return err
	}
	res, err := d.Ingester.Tick(ctx)
	if err != nil {
		return err
	}
	after, err := d.Ingester.CheckUsage(ctx, nil)
	if err != nil {
		return err
	}
	fmt.Printf("ingest: %d calls, %d fetched, %d kept (stale %d, denied %d, invalid %d, dup %d), %d saved, %d stories touched, %d need analysis\n",
		res.Calls, res.Fetched, res.Prep.Kept, res.Prep.Stale, res.Prep.Denied, res.Prep.Invalid, res.Prep.Dup,
		res.Saved, res.Stories, res.NeedAnalysis)
	fmt.Printf("event registry tokens: %d → %d left (%d used by this run)\n", before.Remaining(), after.Remaining(), after.UsedTokens-before.UsedTokens)
	return nil
}

func adminAnalyze(ctx context.Context, d *jobs.Deps) error {
	var total analyze.Result
	for range 3 {
		res, err := d.Analyzer.Run(ctx)
		total.Pending += res.Pending
		total.Analyzed += res.Analyzed
		total.Skipped += res.Skipped
		total.Calls += res.Calls
		if err != nil {
			return err
		}
		if res.Pending < analyze.BatchLimit || res.Analyzed+res.Skipped == 0 {
			break
		}
	}
	fmt.Printf("analyze: %d pending, %d analyzed, %d skipped, %d model calls\n", total.Pending, total.Analyzed, total.Skipped, total.Calls)
	return printSpend(ctx, d)
}

func printFeed(ctx context.Context, d *jobs.Deps, userID string, limit int) error {
	p, err := d.Profiles.Get(ctx, userID)
	if err != nil {
		return err
	}
	if !p.Onboarded() {
		return feed.ErrNotOnboarded
	}
	items, _, err := (&feed.Repo{Pool: d.Store.Pool}).List(ctx, feed.ListQuery{UserID: userID, Limit: limit, Lang: p.Language})
	if err != nil {
		return err
	}
	fmt.Printf("feed (%s, style %s, country %s): %d cards\n\n", p.Language, p.Style, p.Country, len(items))
	for i, it := range items {
		label := "-"
		if it.InterestLabel != nil {
			label = *it.InterestLabel
		}
		tag := ""
		if it.Version > 1 {
			tag = " [update]"
		}
		fmt.Printf("%d. [%s · %s]%s %s\n", i+1, it.Priority, label, tag, it.Headline)
		fmt.Printf("   %s\n", strings.ReplaceAll(it.Body, "\n\n", "\n   "))
		fmt.Printf("   → %s\n", it.Focus)
		var src []string
		for _, s := range it.Sources {
			src = append(src, s.Name+" ("+s.Domain+")")
		}
		fmt.Printf("   sources: %s\n\n", strings.Join(src, ", "))
	}
	return printSpend(ctx, d)
}
