package llm

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
)

func TestCost(t *testing.T) {
	// 50k input + 20k output on Opus 5.5 = 0.20 + 0.40
	if got := Cost("claude-opus-5-5", Usage{Input: 50000, Output: 20000}, false); got != 0.6 {
		t.Fatalf("cost = %v", got)
	}
	if got := Cost("claude-opus-5-5", Usage{Input: 50000, Output: 20000}, true); got != 0.3 {
		t.Fatalf("batch cost = %v", got)
	}
	// 10k in + 2k out on Haiku 5.5 = 0.001 + 0.001
	if got := Cost("claude-haiku-5-5", Usage{Input: 10000, Output: 2000}, false); got != 0.002 {
		t.Fatalf("haiku cost = %v", got)
	}
}

func TestParamsWireShape(t *testing.T) {
	long := strings.Repeat("Explain the news plainly. ", 200) // ~5,000 chars ≈ 1,250 tokens
	deep, _ := json.Marshal(Params(Call{Model: "claude-opus-5-5", System: long, User: "u", Schema: map[string]any{"type": "object"},
		MaxTokens: 16000, Thinking: true, Effort: "medium", Fallback: true}))
	for _, want := range []string{`"thinking":{"type":"adaptive"}`, `"effort":"medium"`, `"cache_control":{"type":"ephemeral"}`,
		`"fallbacks":"default"`, `"max_tokens":16000`} {
		if !strings.Contains(string(deep), want) {
			t.Fatalf("deep call lacks %s:\n%s", want, deep)
		}
	}
	cheap, _ := json.Marshal(Params(Call{Model: "claude-haiku-5-5", System: "short", User: "u", Schema: map[string]any{"type": "object"}}))
	for _, want := range []string{`"thinking":{"type":"disabled"}`, `"effort":"low"`, `"max_tokens":8000`} {
		if !strings.Contains(string(cheap), want) {
			t.Fatalf("cheap call lacks %s:\n%s", want, cheap)
		}
	}
	for _, unwanted := range []string{"cache_control", "fallbacks"} {
		if strings.Contains(string(cheap), unwanted) {
			t.Fatalf("cheap call has %s:\n%s", unwanted, cheap)
		}
	}
}

func TestCacheable(t *testing.T) {
	if Cacheable("claude-haiku-5-5", strings.Repeat("x", 2000)) {
		t.Fatal("500 tokens is below Haiku 5.5's 512 minimum")
	}
	if !Cacheable("claude-haiku-5-5", strings.Repeat("x", 2100)) {
		t.Fatal("525 tokens should cache")
	}
	if Cacheable("some-unknown-model", strings.Repeat("x", 100000)) {
		t.Fatal("unknown models are not cached")
	}
}

func TestAttemptsBillEachModel(t *testing.T) {
	var msg anthropic.BetaMessage
	if err := json.Unmarshal([]byte(`{"id":"m","model":"claude-opus-4-8","usage":{"input_tokens":900,"output_tokens":300,
		"iterations":[{"type":"message","model":"claude-opus-5-5","input_tokens":1000,"output_tokens":0},
		{"type":"fallback_message","model":"claude-opus-4-8","input_tokens":900,"output_tokens":300}]}}`), &msg); err != nil {
		t.Fatal(err)
	}
	got := Attempts(&msg)
	if len(got) != 2 || got[0].Model != "claude-opus-5-5" || got[1].Model != "claude-opus-4-8" || got[1].Usage.Output != 300 {
		t.Fatalf("attempts %+v", got)
	}
	var plain anthropic.BetaMessage
	if err := json.Unmarshal([]byte(`{"id":"m","model":"claude-haiku-5-5","usage":{"input_tokens":10,"output_tokens":5}}`), &plain); err != nil {
		t.Fatal(err)
	}
	if got := Attempts(&plain); len(got) != 1 || got[0].Model != "claude-haiku-5-5" || got[0].Usage.Input != 10 {
		t.Fatalf("top-level attempts %+v", got)
	}
}

func TestDecodeTextSkipsThinking(t *testing.T) {
	var msg anthropic.BetaMessage
	if err := json.Unmarshal([]byte(`{"content":[{"type":"thinking","thinking":"","signature":"s"},{"type":"text","text":"{\"a\":1}"}]}`), &msg); err != nil {
		t.Fatal(err)
	}
	var out struct{ A int }
	if err := decodeText(msg.Content, "explain", &out); err != nil || out.A != 1 {
		t.Fatalf("decode %v %+v", err, out)
	}
}

func TestUntilTomorrow(t *testing.T) {
	now := time.Date(2026, 12, 10, 22, 30, 0, 0, time.UTC)
	if got := UntilTomorrow(now); got != 90*time.Minute {
		t.Fatalf("until tomorrow %v", got)
	}
}

func TestDayAndMonthStart(t *testing.T) {
	now := time.Date(2026, 12, 10, 15, 4, 5, 0, time.FixedZone("x", 4*3600))
	if got := DayStart(now); !got.Equal(time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("day start %v", got)
	}
	if got := MonthStart(now); !got.Equal(time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("month start %v", got)
	}
}
