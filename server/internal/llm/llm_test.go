package llm

import "testing"

func TestCost(t *testing.T) {
	// 50k input + 20k output on Opus 5.5 = 0.20 + 0.40
	if got := Cost("claude-opus-5-5", Usage{Input: 50000, Output: 20000}, false); got != 0.6 {
		t.Fatalf("cost = %v", got)
	}
	if got := Cost("claude-opus-5-5", Usage{Input: 50000, Output: 20000}, true); got != 0.3 {
		t.Fatalf("batch cost = %v", got)
	}
	if MaxPrice("claude-haiku-5-5", "claude-opus-5-5") != "claude-opus-5-5" {
		t.Fatal("max price")
	}
}
