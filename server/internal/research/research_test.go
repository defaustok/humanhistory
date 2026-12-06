package research

import (
	"strings"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/dossier"
)

func TestExtractMemo(t *testing.T) {
	in := "I'll search first.<memo>draft</memo> Let me refine. <memo>\n## [1] A\n- fact\n</memo> trailing"
	if got := ExtractMemo(in); got != "## [1] A\n- fact" {
		t.Fatalf("got %q", got)
	}
	if ExtractMemo("no memo here") != "" {
		t.Fatal("expected empty")
	}
}

func TestMaterialLimitsStories(t *testing.T) {
	ds := dossier.Dossier{Date: "2026-12-05", Weekday: "Saturday", Stories: []dossier.Story{
		{ID: 1, Label: "One", Summary: "s1"}, {ID: 2, Label: "Two"}, {ID: 3, Label: "Three"},
	}}
	m := Material(ds, time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC), 2, 20, 6)
	if !strings.Contains(m, "[2] Two") || strings.Contains(m, "Three") || !strings.Contains(m, "2026-12-06 12:00 UTC") {
		t.Fatalf("material:\n%s", m)
	}
}
