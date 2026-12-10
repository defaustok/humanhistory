// Command humanhistory runs the Glyphier backend: api | worker | migrate | admin.
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/defaustok/humanhistory/server/internal/analyze"
	"github.com/defaustok/humanhistory/server/internal/api"
	"github.com/defaustok/humanhistory/server/internal/briefing"
	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/explain"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/ingest"
	"github.com/defaustok/humanhistory/server/internal/jobs"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/localize"
	"github.com/defaustok/humanhistory/server/internal/newsapi"
	"github.com/defaustok/humanhistory/server/internal/notify"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
)

const usage = `usage: humanhistory <command>

commands:
  api                         serve the private JSON API
  worker                      run ingestion, analysis and curation (River)
  migrate                     apply database migrations
  admin status                pipeline, token and budget overview
  admin ingest-now            pull the minute stream once (needs NEWSAPI_AI_KEY; ignores INGEST_ENABLED)
  admin analyze-now           analyze pending stories (needs ANTHROPIC_API_KEY)
  admin curate --email X      refresh one user's feed now and print it
  admin feed --email X        print a user's feed
  admin explain --story N     write a story's next explainer now (Opus) and print it
  admin brief --scope S       write a briefing now (S = topic:<key> or interest:<id>) and print it
  admin localize (--story N | --scope S) --lang L [--style S]
                              write the localized view of the newest explainer or briefing
  admin usage                 Event Registry token balance and AI spend

Without arguments the ROLE environment variable selects the command (api | worker).
`

func main() {
	if len(os.Args) < 2 {
		// Containers select their role via ROLE (api | worker) so no shell or start command is needed.
		role := os.Getenv("ROLE")
		if role == "" {
			fmt.Fprint(os.Stderr, usage)
			os.Exit(2)
		}
		os.Args = append(os.Args, strings.Fields(role)...)
	}
	var logOut io.Writer = os.Stdout
	if os.Args[1] == "admin" {
		logOut = os.Stderr // keep admin output readable
	}
	log := slog.New(slog.NewJSONHandler(logOut, &slog.HandlerOptions{Level: slog.LevelInfo}))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var err error
	switch os.Args[1] {
	case "api":
		err = runAPI(ctx, log)
	case "worker":
		err = runWorker(ctx, log)
	case "migrate":
		err = withStore(ctx, func(_ config.Config, st *store.Store) error { return st.Migrate(ctx) })
	case "admin":
		err = runAdmin(ctx, log, os.Args[2:])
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

// newDeps wires every component from the config. AI and Event Registry clients stay nil without keys.
func newDeps(cfg config.Config, st *store.Store, log *slog.Logger) *jobs.Deps {
	gov := &llm.Governor{Store: st, MonthlyCap: cfg.MonthlyBudgetUSD}
	deep := &llm.DeepBudget{Store: st, DailyCap: cfg.DeepDailyUSD, Gov: gov}
	n := &notify.Notifier{Token: cfg.TelegramBotToken, ChatID: cfg.TelegramChatID, Log: log}
	profiles := &profile.Repo{Pool: st.Pool}
	budget := &feed.Budget{Store: st, DailyCapUSD: cfg.UserDailyAIUSD, Gov: gov}
	var caller llm.JSONCaller
	if cfg.AnthropicAPIKey != "" {
		caller = llm.New(cfg.AnthropicAPIKey, st, log)
	}
	var news ingest.Source
	if cfg.NewsAPIKey != "" {
		news = newsapi.New(cfg.NewsAPIKey)
	}
	return &jobs.Deps{
		Store: st, Log: log, Notify: n, Gov: gov, Profiles: profiles, Budget: budget,
		Ingester: &ingest.Ingester{
			Store: st, News: news, Profiles: profiles, Notify: n, Log: log,
			MaxArticles: cfg.IngestMaxArticles, Interval: cfg.IngestInterval, TokenReserve: cfg.ERTokenReserve,
		},
		Analyzer:         &analyze.Analyzer{Pool: st.Pool, LLM: caller, Model: cfg.AnalyzeModel, Gov: gov, Log: log},
		Curator:          &feed.Curator{Store: st, Profiles: profiles, LLM: caller, Model: cfg.CurateModel, Budget: budget, Log: log},
		Distiller:        &feed.Distiller{Profiles: profiles, LLM: caller, Model: cfg.CurateModel, Budget: budget, Log: log},
		Resolver:         &feed.Resolver{Profiles: profiles, LLM: caller, Model: cfg.CurateModel, Budget: budget, Log: log},
		Explainer:        &explain.Writer{Pool: st.Pool, LLM: caller, Model: cfg.ExplainModel, Budget: deep, Log: log},
		Briefer:          &briefing.Writer{Pool: st.Pool, LLM: caller, Model: cfg.BriefingModel, Budget: deep, Log: log},
		Localizer:        &localize.Localizer{Pool: st.Pool, LLM: caller, Model: cfg.LocalizeModel, Gov: gov, Log: log},
		IngestActive:     cfg.IngestActive(),
		IngestInterval:   cfg.IngestInterval,
		TargetedInterval: cfg.IngestTargetedInterval,
	}
}

func runAPI(ctx context.Context, log *slog.Logger) error {
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		rc, err := jobs.NewInsertOnly(st.Pool, log)
		if err != nil {
			return err
		}
		profiles := &profile.Repo{Pool: st.Pool}
		gov := &llm.Governor{Store: st, MonthlyCap: cfg.MonthlyBudgetUSD}
		q := &jobs.Queue{
			Client: rc, Pool: st.Pool, Profiles: profiles,
			Budget: &feed.Budget{Store: st, DailyCapUSD: cfg.UserDailyAIUSD, Gov: gov},
		}
		deep := &llm.DeepBudget{Store: st, DailyCap: cfg.DeepDailyUSD, Gov: gov}
		srv := &http.Server{Handler: api.New(st, q, deep, gov, log).Router(), ReadHeaderTimeout: 10 * time.Second}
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

func runWorker(ctx context.Context, log *slog.Logger) error {
	return withStore(ctx, func(cfg config.Config, st *store.Store) error {
		if err := cfg.RequireAI(); err != nil {
			return err
		}
		if err := st.Migrate(ctx); err != nil {
			return err
		}
		d := newDeps(cfg, st, log)
		rc, err := jobs.NewWorkerClient(d)
		if err != nil {
			return err
		}
		if err := rc.Start(ctx); err != nil {
			return err
		}
		log.Info("worker started", "ingest_active", d.IngestActive, "ingest_interval", cfg.IngestInterval.String(),
			"analyze_model", cfg.AnalyzeModel, "curate_model", cfg.CurateModel, "explain_model", cfg.ExplainModel,
			"briefing_model", cfg.BriefingModel, "localize_model", cfg.LocalizeModel, "deep_daily_usd", cfg.DeepDailyUSD)
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		return rc.Stop(sctx)
	})
}
