package writer

import (
	"strings"
	"testing"
)

func TestValidate(t *testing.T) {
	good := Output{
		Title: "The Weight of Small Agreements", Summary: "A quiet day of negotiations.",
		Essay: strings.Repeat("I watched them argue and agree. ", 100), Tags: []string{"diplomacy", "trade", "climate"},
		Significance: 22, StoryRefs: []int64{1},
	}
	if p := Validate(good, map[int64]bool{1: true}); len(p) != 0 {
		t.Fatalf("unexpected problems: %v", p)
	}
	bad := good
	bad.Essay = "# Heading\n- list item according to Reuters " + strings.Repeat("word ", 50)
	bad.StoryRefs = []int64{99}
	p := Validate(bad, map[int64]bool{1: true})
	if len(p) < 4 {
		t.Fatalf("expected several problems, got %v", p)
	}
}

func TestParseOutput(t *testing.T) {
	o, err := ParseOutput(`{"title":" T ","summary":"S","essay":"E","tags":["AI"," Elections"],"significance":5,"significance_rationale":"r","quiet_day":true,"story_refs":[1,2]}`)
	if err != nil || o.Title != "T" || o.Tags[1] != "elections" || !o.QuietDay {
		t.Fatalf("%+v %v", o, err)
	}
}

func TestParseOutputRejectsEmpty(t *testing.T) {
	for _, in := range []string{"null", "{}", `{"title":"x","essay":"  "}`, ""} {
		if _, err := ParseOutput(in); err == nil {
			t.Errorf("ParseOutput(%q) accepted an empty essay", in)
		}
	}
	if _, err := ParseOutput(`{"title":"T","essay":"Words here."}`); err != nil {
		t.Errorf("valid output rejected: %v", err)
	}
}
