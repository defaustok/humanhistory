// Command humanhistory runs the HumanHistory backend: api | worker | migrate | admin | eval.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/defaustok/humanhistory/server/internal/api"
	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/day"
	"github.com/defaustok/humanhistory/server/internal/httpx"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/pipeline"
	"github.com/defaustok/humanhistory/server/internal/publish"
	"github.com/defaustok/humanhistory/server/internal/sources/gdelt"
	"github.com/defaustok/humanhistory/server/internal/sources/hn"
	"github.com/defaustok/humanhistory/server/internal/sources/publisher"
	"github.com/defaustok/humanhistory/server/internal/sources/wiki"
	"github.com/defaustok/humanhistory/server/internal/store"
)

const usage = `usage: humanhistory <command>

commands:
  api                         serve the read-only JSON API
  worker                      run the scheduler and pipeline (River)
  migrate                     apply database migrations
  admin status                pipeline + budget overview
  admin run --day D           run one day end-to-end and publish it
  admin collect --day D       collect sources for one day (no AI)
  admin rerun --day D --from S  reset a day to status S (pending|collected|briefed|ready)
  admin revalidate --day D    refresh the web cache for a day and its neighbours
  admin backfill pause|resume
  eval --days D1,D2 [--model M] [--out DIR]   write draft essays (not published) for review
`

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	if len(os.Args) < 2 {
		// Containers select their role via ROLE (api | worker) so no shell or start command is needed.
		role := os.Getenv("ROLE")
		if role == "" {
			fmt.Fprint(os.Stderr, usage)
			os.Exit(2)
		}
		os.Args = append(os.Args, strings.Fields(role)...)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var err error
	switch os.Args[1] {
	case "api":
		err = runAPI(ctx, log)
	case "worker":
		err = runWorker(ctx, log)
	case "migrate":
		err = withStore(ctx, func(cfg config.Config, st *store.Store) error { return st.Migrate(ctx) })
	case "admin":
		err = runAdmin(ctx, log, os.Args[2:])
	case "eval":
		err = runEval(ctx, log, os.Args[2:])
	default:
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	if err != nil && !errors.Is(err, context.Canceled) {
		log.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func withStore(ctx context.Context, fn func(config.Config, *store.Store) error) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	st, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer st.Close()
	return fn(cfg, st)
}

func runAPI(ctx context.Context, log *slog.Logger) error {
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		srv := &http.Server{Handler: (&api.Server{Store: st, Log: log}).Router(), ReadHeaderTimeout: 10 * time.Second}
		ln, err := net.Listen("tcp", ":"+cfg.Port) // dual-stack: Railway's private network is IPv6
		if err != nil {
			return err
		}
		log.Info("api listening", "addr", ln.Addr().String())
		go func() {
			<-ctx.Done()
			sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			_ = srv.Shutdown(sctx)
		}()
		if err := srv.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	})
}

func newProcessor(cfg config.Config, st *store.Store, log *slog.Logger) *pipeline.Processor {
	h := httpx.New(cfg.UserAgent())
	p := &pipeline.Processor{
		Cfg: cfg, Store: st, Log: log,
		Wiki:   &wiki.Client{HTTP: h},
		GDELT:  &gdelt.Client{HTTP: h},
		HN:     &hn.Client{HTTP: h},
		Pub:    &publisher.Fetcher{HTTP: h, WaybackEnabled: cfg.WaybackEnabled},
		Gov:    &llm.Governor{Store: st, MonthlyCap: cfg.MonthlyBudgetUSD, ReservePerDay: cfg.LiveReservePerDayUSD},
		Reval:  &publish.Revalidator{URL: cfg.WebRevalidateURL, Secret: cfg.RevalidateSecret},
		Notify: &notify.Notifier{Token: cfg.TelegramBotToken, ChatID: cfg.TelegramChatID, Log: log},
	}
	if cfg.AnthropicAPIKey != "" {
		p.LLM = llm.New(cfg.AnthropicAPIKey, st, log)
	}
	return p
}

func runWorker(ctx context.Context, log *slog.Logger) error {
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := cfg.RequireAI(); err != nil {
			return err
		}
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		p := newProcessor(cfg, st, log)
		rc, err := pipeline.NewRiver(p)
		if err != nil {
			return err
		}
		if err := rc.Start(ctx); err != nil {
			return err
		}
		log.Info("worker started", "backfill", cfg.BackfillEnabled, "writer", cfg.WriterModel, "live_hour_utc", cfg.LiveRunHourUTC)
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		return rc.Stop(sctx)
	})
}

func runAdmin(ctx context.Context, log *slog.Logger, args []string) error {
	if len(args) == 0 {
		fmt.Fprint(os.Stderr, usage)
		return nil
	}
	fs := flag.NewFlagSet("admin", flag.ExitOnError)
	dayFlag := fs.String("day", "", "yyyy-mm-dd")
	from := fs.String("from", "pending", "status to reset to")
	_ = fs.Parse(args[1:])
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		p := newProcessor(cfg, st, log)
		parseDay := func() (time.Time, error) {
			if *dayFlag == "" {
				return time.Time{}, errors.New("--day is required")
			}
			return day.Parse(*dayFlag)
		}
		switch args[0] {
		case "status":
			counts, err := st.CountByStatus(ctx)
			if err != nil {
				return err
			}
			b, err := p.Gov.Status(ctx, time.Now())
			if err != nil {
				return err
			}
			fmt.Printf("days by status: %v\n", counts)
			fmt.Printf("budget: spent $%.2f of $%.0f this month · in-flight $%.2f · live reserve $%.2f · backfill available $%.2f\n",
				b.Spent, b.Cap, b.InFlight, b.LiveReserve, b.BackfillAvailable)
			fmt.Printf("backfill enabled: %v\n", p.BackfillEnabled(ctx))
			return nil
		case "run":
			d, err := parseDay()
			if err != nil {
				return err
			}
			if err := cfg.RequireAI(); err != nil {
				return err
			}
			return p.RunSync(ctx, d, "live", "published")
		case "collect":
			d, err := parseDay()
			if err != nil {
				return err
			}
			if err := st.UpsertDay(ctx, d, "backfill"); err != nil {
				return err
			}
			return p.Collect(ctx, d)
		case "revalidate":
			d, err := parseDay()
			if err != nil {
				return err
			}
			p.Revalidate(ctx, d)
			return nil
		case "rerun":
			d, err := parseDay()
			if err != nil {
				return err
			}
			return st.SetStatus(ctx, d, *from, "")
		case "backfill":
			if len(args) < 2 {
				return errors.New("admin backfill pause|resume")
			}
			return st.SetSetting(ctx, "backfill_paused", fmt.Sprint(args[1] == "pause"))
		}
		return fmt.Errorf("unknown admin command %q", args[0])
	})
}

func runEval(ctx context.Context, log *slog.Logger, args []string) error {
	fs := flag.NewFlagSet("eval", flag.ExitOnError)
	days := fs.String("days", "", "comma-separated yyyy-mm-dd")
	model := fs.String("model", "", "writer model override")
	out := fs.String("out", "eval/out", "output directory")
	_ = fs.Parse(args)
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := cfg.RequireAI(); err != nil {
			return err
		}
		if *model != "" {
			cfg.WriterModel = *model
		}
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		p := newProcessor(cfg, st, log)
		dir := filepath.Join(*out, cfg.WriterModel)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		for _, ds := range strings.Split(*days, ",") {
			d, err := day.Parse(strings.TrimSpace(ds))
			if err != nil {
				return err
			}
			if row, err := st.GetDay(ctx, d); err == nil && row.Status == "draft" {
				_ = st.SetStatus(ctx, d, "ready", "") // rewrite with this model
			}
			before := 0.0
			if row, err := st.GetDay(ctx, d); err == nil {
				before = row.CostUSD
			}
			t0 := time.Now()
			if err := p.RunSync(ctx, d, "backfill", "draft"); err != nil {
				log.Error("eval day failed", "day", ds, "err", err)
				continue
			}
			row, _ := st.GetDay(ctx, d)
			md := fmt.Sprintf("# %s\n\n*%s · %s · significance %d · quiet=%v · tags: %s · model %s · cost $%.3f · %s*\n\n> %s\n\n%s\n\n---\nSignificance rationale: %s\n",
				row.Title, day.Format(d), d.Weekday(), row.Significance, row.QuietDay, strings.Join(row.Tags, ", "),
				row.WriterModel, row.CostUSD-before, time.Since(t0).Round(time.Second), row.Summary, row.Essay, row.SignificanceRationale)
			path := filepath.Join(dir, day.Format(d)+".md")
			if err := os.WriteFile(path, []byte(md), 0o644); err != nil {
				return err
			}
			log.Info("eval written", "path", path, "words", len(strings.Fields(row.Essay)), "cost_usd", row.CostUSD-before)
		}
		return nil
	})
}
