// Command humanhistory runs the Glyphier backend: api | worker | migrate | admin.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/defaustok/humanhistory/server/internal/api"
	"github.com/defaustok/humanhistory/server/internal/config"
	"github.com/defaustok/humanhistory/server/internal/store"
)

const usage = `usage: humanhistory <command>

commands:
  api       serve the private JSON API
  migrate   apply database migrations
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
	case "migrate":
		err = withStore(ctx, func(cfg config.Config, st *store.Store) error { return st.Migrate(ctx) })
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
