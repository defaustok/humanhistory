package day

import (
	"testing"
	"time"
)

func TestRangeAndHelpers(t *testing.T) {
	a, _ := Parse("2022-11-30")
	b, _ := Parse("2022-12-02")
	r := Range(a, b)
	if len(r) != 3 || Format(r[2]) != "2022-12-02" {
		t.Fatalf("range = %v", r)
	}
	if got := DaysLeftInMonth(a); got != 1 {
		t.Fatalf("days left = %d", got)
	}
	now := time.Date(2026, 12, 6, 2, 0, 0, 0, time.UTC)
	if Format(Yesterday(now)) != "2026-12-05" {
		t.Fatal("yesterday")
	}
	if _, err := Parse("2026-13-01"); err == nil {
		t.Fatal("expected error")
	}
}
