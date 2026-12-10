package briefing

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/profile"
)

func input(id int64, title string) Input {
	return Input{Story: feed.Story{ID: id, Analysis: feed.Analysis{Title: title}}}
}

func TestSanitize(t *testing.T) {
	stories := []Input{input(1, "One"), input(2, "Two"), input(3, "Three"), input(4, "Four"), input(5, "Five")}
	raw := feed.Briefing{
		Summary: " Chips  and power. ",
		Forces: []feed.Force{
			{Title: "Controls bite", Explanation: "Prices rise.", Trend: "rising", StoryIDs: []int64{1, 99, 1, 2, 3, 4, 5}},
			{Title: "Ghost force", Explanation: "Cites nothing real.", Trend: "steady", StoryIDs: []int64{77}},
			{Title: "Bad trend", Explanation: "x", Trend: "exploding", StoryIDs: []int64{2}},
			{Title: "Energy limits", Explanation: "Grids strain.", Trend: "easing", StoryIDs: []int64{5}},
		},
		Changed: []string{"a", "b", "c", "d"}, Watch: nil,
		StoryTitles: []feed.StoryTitle{{StoryID: 1, Title: "Chips cost triple"}, {StoryID: 77, Title: "Ghost"}, {StoryID: 5, Title: " "}},
	}
	out, ok := Sanitize(raw, stories)
	if !ok {
		t.Fatal("usable briefing rejected")
	}
	if out.Summary != "Chips and power." || len(out.Forces) != 2 || out.Forces[1].Title != "Energy limits" {
		t.Fatalf("forces %+v", out.Forces)
	}
	if fmt.Sprint(out.Forces[0].StoryIDs) != "[1 2 3 4]" {
		t.Fatalf("story ids %v (unknown dropped, deduped, capped at 4)", out.Forces[0].StoryIDs)
	}
	if fmt.Sprint(out.StoryTitles) != "[{1 Chips cost triple} {2 Two} {3 Three} {4 Four} {5 Five}]" {
		t.Fatalf("titles %v", out.StoryTitles)
	}
	if len(out.Changed) != 3 || out.Watch == nil {
		t.Fatalf("lists %v %v", out.Changed, out.Watch)
	}
	raw.Forces = raw.Forces[:2]
	if _, ok := Sanitize(raw, stories); ok {
		t.Fatal("one grounded force is not a briefing")
	}
}

func TestDue(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	written := now.Add(-4 * time.Hour)
	story := func(id int64, sig int, analyzed time.Time) feed.Story {
		return feed.Story{ID: id, Significance: sig, AnalyzedAt: analyzed}
	}
	old := []feed.Story{story(1, 60, written.Add(-time.Hour)), story(2, 60, written.Add(-time.Hour)), story(3, 60, written.Add(-time.Hour))}
	prev := &Stored{CreatedAt: written, StoryIDs: []int64{1, 2, 3, 4}}
	newSig := append(old[:3:3], story(5, 45, now.Add(-time.Hour)), story(6, 70, now.Add(-time.Hour)))
	for _, c := range []struct {
		name  string
		prev  *Stored
		cands []feed.Story
		now   time.Time
		want  bool
	}{
		{"first briefing", nil, old, now, true},
		{"fewer than 3 stories", nil, old[:2], now, false},
		{"nothing new", prev, old, now, false},
		{"two new significant stories", prev, newSig, now, true},
		{"but written under 3 hours ago", prev, newSig, written.Add(2 * time.Hour), false},
		{"only one new significant story", prev, newSig[:4], now, false},
		{"new but minor stories", prev, append(old[:3:3], story(5, 39, now), story(6, 20, now)), now, false},
		{"already covered stories", prev, append(old[:3:3], story(4, 80, now), story(5, 80, now)), now, false},
	} {
		if got := Due(c.prev, c.cands, c.now); got != c.want {
			t.Errorf("%s: due = %v, want %v", c.name, got, c.want)
		}
	}
}

func TestScopeAndMaterial(t *testing.T) {
	if Scope(profile.Interest{Kind: "topic", TopicKey: "ai", ID: 4}) != "topic:ai" || Scope(profile.Interest{Kind: "custom", ID: 12}) != "interest:12" {
		t.Fatal("scope names")
	}
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	explained := input(88, "Chips sell at triple price")
	explained.Significance, explained.LastSeen = 70, now.Add(-5*time.Hour)
	explained.Explainer = &feed.Explainer{WhatHappened: "Resellers charge $2.7M.", WhyItMatters: "Controls raise costs.",
		Consequences: []feed.Consequence{{Text: "Checks tighten", Horizon: "weeks", Likelihood: "likely", Who: "resellers"}}}
	triaged := input(89, "Grid operator warns")
	triaged.Analysis.Summary, triaged.Analysis.Why = "Data centres strain grids.", "Power is scarce."
	triaged.Analysis.Next = []feed.Next{{Text: "Rationing", Horizon: "months", Likelihood: "possible"}}
	prev := &Stored{CreatedAt: now.Add(-6 * time.Hour), Content: feed.Briefing{Summary: "Earlier picture."}}
	m := Material(Area{Name: "Artificial intelligence", Hint: "AI models"}, []Input{explained, triaged}, prev, now)
	for _, want := range []string{`<area name="Artificial intelligence">AI models</area>`, `<previous_briefing written="2026-12-10 06:00 UTC">`,
		`"summary":"Earlier picture."`, `<story id="88" age="5h" significance="70">`, "what_happened: Resellers charge $2.7M.",
		"consequence (likely, weeks, resellers): Checks tighten", "summary: Data centres strain grids.", "next (possible, months): Rationing"} {
		if !strings.Contains(m, want) {
			t.Fatalf("material lacks %q:\n%s", want, m)
		}
	}
	if strings.Contains(m, "summary: \n") {
		t.Fatal("an explained story must not also print its triage")
	}
}
