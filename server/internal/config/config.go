// Package config loads runtime configuration from environment variables.
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// DeniedSources are publishers whose terms forbid AI use of their content (owner decision, checked 2026-12-06).
// Ingestion passes them to Event Registry as ignoreSourceUri and drops any article from them that slips through.
var DeniedSources = []string{"reuters.com", "apnews.com", "nytimes.com", "bbc.co.uk", "bbc.com", "theguardian.com"}

// Denied reports whether a source domain (or a subdomain of it) is on the deny-list.
func Denied(domain string) bool {
	domain = strings.TrimPrefix(strings.ToLower(strings.TrimSpace(domain)), "www.")
	for _, d := range DeniedSources {
		if domain == d || strings.HasSuffix(domain, "."+d) {
			return true
		}
	}
	return false
}

// Config holds every runtime setting. Secrets come only from the environment.
type Config struct {
	DatabaseURL string
	Port        string

	AnthropicAPIKey  string
	AnalyzeModel     string
	CurateModel      string
	ExplainModel     string
	BriefingModel    string
	LocalizeModel    string
	MonthlyBudgetUSD float64
	UserDailyAIUSD   float64
	DeepDailyUSD     float64 // daily cap on explain + briefing (Opus) spend

	NewsAPIKey             string
	IngestEnabled          bool
	IngestInterval         time.Duration
	IngestTargetedInterval time.Duration
	IngestMaxArticles      int
	ERTokenReserve         int

	TelegramBotToken string
	TelegramChatID   string
}

// Load reads configuration from the environment and validates it.
func Load() (Config, error) {
	c := Config{
		DatabaseURL:            os.Getenv("DATABASE_URL"),
		Port:                   env("PORT", "8080"),
		AnthropicAPIKey:        os.Getenv("ANTHROPIC_API_KEY"),
		AnalyzeModel:           env("ANALYZE_MODEL", "claude-haiku-5-5"),
		CurateModel:            env("CURATE_MODEL", "claude-haiku-5-5"),
		ExplainModel:           env("EXPLAIN_MODEL", "claude-opus-5-5"),
		BriefingModel:          env("BRIEFING_MODEL", "claude-opus-5-5"),
		LocalizeModel:          env("LOCALIZE_MODEL", "claude-haiku-5-5"),
		MonthlyBudgetUSD:       envFloat("AI_MONTHLY_BUDGET_USD", 500),
		UserDailyAIUSD:         envFloat("USER_DAILY_AI_USD", 0.03),
		DeepDailyUSD:           envFloat("DEEP_DAILY_USD", 12),
		NewsAPIKey:             strings.TrimSpace(os.Getenv("NEWSAPI_AI_KEY")),
		IngestEnabled:          envBool("INGEST_ENABLED", false),
		IngestInterval:         envDuration("INGEST_INTERVAL", 15*time.Minute),
		IngestTargetedInterval: envDuration("INGEST_TARGETED_INTERVAL", 2*time.Hour),
		IngestMaxArticles:      envInt("INGEST_MAX_ARTICLES", 100),
		ERTokenReserve:         envInt("ER_TOKEN_RESERVE", 300),
		TelegramBotToken:       os.Getenv("TELEGRAM_BOT_TOKEN"),
		TelegramChatID:         os.Getenv("TELEGRAM_CHAT_ID"),
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	if c.IngestInterval < time.Minute {
		return c, fmt.Errorf("INGEST_INTERVAL must be at least 1m")
	}
	if c.IngestTargetedInterval < 5*time.Minute {
		return c, fmt.Errorf("INGEST_TARGETED_INTERVAL must be at least 5m")
	}
	if c.IngestMaxArticles < 1 || c.IngestMaxArticles > 2000 {
		return c, fmt.Errorf("INGEST_MAX_ARTICLES must be 1-2000")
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

// IngestActive reports whether the scheduled ingestion jobs may call Event Registry.
func (c Config) IngestActive() bool { return c.IngestEnabled && c.NewsAPIKey != "" }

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

func envDuration(k string, def time.Duration) time.Duration {
	if v, err := time.ParseDuration(env(k, "")); err == nil {
		return v
	}
	return def
}
