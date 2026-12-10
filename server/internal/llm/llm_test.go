package llm

import (
	"testing"
	"time"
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

func TestDayAndMonthStart(t *testing.T) {
	now := time.Date(2026, 12, 10, 15, 4, 5, 0, time.FixedZone("x", 4*3600))
	if got := DayStart(now); !got.Equal(time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("day start %v", got)
	}
	if got := MonthStart(now); !got.Equal(time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("month start %v", got)
	}
}
