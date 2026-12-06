// Package config loads runtime configuration from environment variables.
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds every runtime setting. Secrets come only from the environment.
type Config struct {
	DatabaseURL string
	Port        string

	AnthropicAPIKey      string
	WriterModel          string
	BriefModel           string
	MonthlyBudgetUSD     float64
	LiveReservePerDayUSD float64
	PromptVersion        string

	BackfillEnabled            bool
	BackfillStart              time.Time
	BackfillMaxInFlightCollect int
	LiveRunHourUTC             int

	ContactURL         string
	GDELTEnabled       bool
	PublisherMaxPerDay int
	WaybackEnabled     bool

	// Web research before writing (Claude server-side web_search/web_fetch). Only for recent days:
	// for older days search returns later reporting, which would leak hindsight.
	ResearchEnabled     bool
	ResearchModel       string
	ResearchMaxAgeDays  int
	ResearchMaxSearches int64
	ResearchMaxFetches  int64

	WebRevalidateURL string
	RevalidateSecret string
	TelegramBotToken string
	TelegramChatID   string
}

// Load reads configuration from the environment and validates it.
func Load() (Config, error) {
	c := Config{
		DatabaseURL:                os.Getenv("DATABASE_URL"),
		Port:                       env("PORT", "8080"),
		AnthropicAPIKey:            os.Getenv("ANTHROPIC_API_KEY"),
		WriterModel:                env("WRITER_MODEL", "claude-opus-5-5"),
		BriefModel:                 env("BRIEF_MODEL", "claude-haiku-5-5"),
		MonthlyBudgetUSD:           envFloat("AI_MONTHLY_BUDGET_USD", 300),
		LiveReservePerDayUSD:       envFloat("LIVE_RESERVE_PER_DAY_USD", 1.5),
		PromptVersion:              env("PROMPT_VERSION", "v2"),
		BackfillEnabled:            envBool("BACKFILL_ENABLED", false),
		BackfillMaxInFlightCollect: envInt("BACKFILL_MAX_INFLIGHT_COLLECT", 2),
		LiveRunHourUTC:             envInt("LIVE_RUN_HOUR_UTC", 3),
		ContactURL:                 env("CONTACT_URL", "https://github.com/defaustok/humanhistory"),
		GDELTEnabled:               envBool("GDELT_ENABLED", true),
		PublisherMaxPerDay:         envInt("PUBLISHER_MAX_PER_DAY", 60),
		WaybackEnabled:             envBool("WAYBACK_ENABLED", true),
		ResearchEnabled:            envBool("RESEARCH_ENABLED", true),
		ResearchModel:              env("RESEARCH_MODEL", "claude-sonnet-5-5"),
		ResearchMaxAgeDays:         envInt("RESEARCH_MAX_AGE_DAYS", 3),
		ResearchMaxSearches:        int64(envInt("RESEARCH_MAX_SEARCHES", 20)),
		ResearchMaxFetches:         int64(envInt("RESEARCH_MAX_FETCHES", 6)),
		WebRevalidateURL:           os.Getenv("WEB_REVALIDATE_URL"),
		RevalidateSecret:           os.Getenv("REVALIDATE_SECRET"),
		TelegramBotToken:           os.Getenv("TELEGRAM_BOT_TOKEN"),
		TelegramChatID:             os.Getenv("TELEGRAM_CHAT_ID"),
	}
	start, err := time.Parse("2006-01-02", env("BACKFILL_START", "2022-11-30"))
	if err != nil {
		return c, fmt.Errorf("BACKFILL_START: %w", err)
	}
	c.BackfillStart = start.UTC()
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	if c.LiveRunHourUTC < 0 || c.LiveRunHourUTC > 23 {
		return c, fmt.Errorf("LIVE_RUN_HOUR_UTC must be 0-23")
	}
	return c, nil
}

// RequireAI returns an error when AI credentials are missing.
func (c Config) RequireAI() error {
	if c.AnthropicAPIKey == "" {
		return fmt.Errorf("ANTHROPIC_API_KEY is required")
	}
	return nil
}

// UserAgent is the crawler identity; the contact URL satisfies Wikimedia's UA policy.
func (c Config) UserAgent() string {
	return "HumanHistoryBot/1.0 (+" + c.ContactURL + ")"
}

func env(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func envInt(k string, def int) int {
	if v, err := strconv.Atoi(env(k, "")); err == nil {
		return v
	}
	return def
}

func envFloat(k string, def float64) float64 {
	if v, err := strconv.ParseFloat(env(k, ""), 64); err == nil {
		return v
	}
	return def
}

func envBool(k string, def bool) bool {
	if v, err := strconv.ParseBool(env(k, "")); err == nil {
		return v
	}
	return def
}
