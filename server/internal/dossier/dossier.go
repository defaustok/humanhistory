// Package dossier builds the writer's source pack for a day under a token budget.
package dossier

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// Story is one story as presented to the writer.
type Story struct {
	ID         int64    `json:"id"`
	Rank       int      `json:"rank"`
	Label      string   `json:"label"`
	Section    string   `json:"section"`
	Coverage   string   `json:"coverage,omitempty"`
	Events     []string `json:"events,omitempty"`
	Summary    string   `json:"summary,omitempty"`
	KeyFacts   []string `json:"key_facts,omitempty"`
	Contested  string   `json:"contested,omitempty"`
	Background string   `json:"background,omitempty"`
	Reports    []string `json:"reports,omitempty"`
}

// Recent is the top story labels of a previous day.
type Recent struct {
	Date   string   `json:"date"`
	Labels []string `json:"labels"`
}

// Dossier is the full writer input (stored on the day for reproducibility).
type Dossier struct {
	Date      string   `json:"date"`
	Weekday   string   `json:"weekday"`
	Recent    []Recent `json:"recent"`
	Stories   []Story  `json:"stories"`
	AlsoNoted []string `json:"also_noted,omitempty"`
	Attention []string `json:"attention,omitempty"`
	Tech      []string `json:"tech,omitempty"`
	// Research is the web research memo for the day (empty when research was skipped or failed).
	Research     string `json:"research,omitempty"`
	ResearchDone bool   `json:"research_done,omitempty"`
}

// Budget controls how much text goes in.
type Budget struct {
	Detailed, Compact, AlsoNoted int
	BackgroundWords, ReportWords int
	Reports                      int
	MaxTokens                    int
}

// DefaultBudget targets ~35–48k tokens.
var DefaultBudget = Budget{Detailed: 15, Compact: 25, AlsoNoted: 40, BackgroundWords: 380, ReportWords: 300, Reports: 2, MaxTokens: 48000}

// Signals are the extra lists shown to the writer.
type Signals struct {
	Spikes []string
	HN     []string
}

// Build assembles the dossier, shrinking excerpts until it fits the token budget.
func Build(d time.Time, data store.DayData, recent map[time.Time][]string, sig Signals, b Budget) (Dossier, int) {
	for attempt := 0; attempt < 5; attempt++ {
		ds := build(d, data, recent, sig, b)
		tok := EstimateTokens(ds.Render())
		if tok <= b.MaxTokens || attempt == 4 {
			return ds, tok
		}
		b.BackgroundWords = b.BackgroundWords * 3 / 4
		b.ReportWords = b.ReportWords * 3 / 4
		if attempt >= 1 {
			b.Reports = 1
		}
		if attempt >= 2 {
			b.Compact = b.Compact * 2 / 3
		}
	}
	panic("unreachable")
}

func build(d time.Time, data store.DayData, recent map[time.Time][]string, sig Signals, b Budget) Dossier {
	ds := Dossier{Date: d.Format("2006-01-02"), Weekday: d.Weekday().String(), Attention: sig.Spikes, Tech: sig.HN}
	var days []time.Time
	for k := range recent {
		days = append(days, k)
	}
	sort.Slice(days, func(i, j int) bool { return days[i].Before(days[j]) })
	for _, k := range days {
		ds.Recent = append(ds.Recent, Recent{Date: k.Format("2006-01-02"), Labels: recent[k]})
	}
	stories := append([]store.Story(nil), data.Stories...)
	sort.SliceStable(stories, func(i, j int) bool { return rankOf(stories[i]) < rankOf(stories[j]) })
	for i, st := range stories {
		events := eventTexts(data, st)
		switch {
		case i < b.Detailed:
			s := Story{ID: st.ID, Rank: i + 1, Label: st.Label, Section: st.Section, Coverage: Describe(st.Coverage), Events: events}
			if st.Brief != nil {
				s.Summary, s.KeyFacts, s.Contested = st.Brief.Summary, st.Brief.KeyFacts, st.Brief.Contested
			}
			bg, reports := docTexts(data, st, b)
			s.Background, s.Reports = bg, reports
			ds.Stories = append(ds.Stories, s)
		case i < b.Detailed+b.Compact:
			s := Story{ID: st.ID, Rank: i + 1, Label: st.Label, Section: st.Section, Coverage: Describe(st.Coverage), Events: limit(events, 3)}
			if st.Brief != nil {
				s.Summary = st.Brief.Summary
			}
			ds.Stories = append(ds.Stories, s)
		default:
			for _, e := range limit(events, 2) {
				if len(ds.AlsoNoted) < b.AlsoNoted {
					ds.AlsoNoted = append(ds.AlsoNoted, e)
				}
			}
			if len(events) == 0 && st.Brief != nil && len(ds.AlsoNoted) < b.AlsoNoted {
				ds.AlsoNoted = append(ds.AlsoNoted, st.Label+": "+st.Brief.Summary)
			}
		}
	}
	return ds
}

func rankOf(s store.Story) int {
	if s.Rank > 0 {
		return s.Rank
	}
	return 1 << 20
}

func eventTexts(data store.DayData, st store.Story) []string {
	var out []string
	for _, id := range st.EventIDs {
		if e, ok := data.Events[id]; ok {
			out = append(out, e.Text)
		}
	}
	return out
}

func docTexts(data store.DayData, st store.Story, b Budget) (string, []string) {
	var bg string
	var reports []string
	for _, id := range st.DocumentIDs {
		doc, ok := data.Documents[id]
		if !ok || doc.FetchStatus != "ok" || doc.Body == "" {
			continue
		}
		switch doc.Kind {
		case "wikirev":
			if bg == "" {
				bg = textutil.TruncateWords(doc.Body, b.BackgroundWords)
			}
		default:
			if len(reports) < b.Reports {
				reports = append(reports, textutil.TruncateWords(doc.Body, b.ReportWords))
			}
		}
	}
	return bg, reports
}

func limit(v []string, n int) []string {
	if len(v) > n {
		return v[:n]
	}
	return v
}

// Describe renders coverage signals without naming any outlet.
func Describe(c store.Coverage) string {
	var parts []string
	if c.GDELTArticles > 0 {
		p := fmt.Sprintf("%d articles from %d outlets", c.GDELTArticles, c.GDELTDomains)
		if c.WireDomains+c.MajorDomains > 0 {
			p += fmt.Sprintf(" (%d wire services, %d established outlets)", c.WireDomains, c.MajorDomains)
		}
		if c.Countries > 0 {
			p += fmt.Sprintf(" about events in %d countries", c.Countries)
		}
		p += fmt.Sprintf("; average tone %.1f", c.Tone)
		parts = append(parts, p)
	}
	if c.Pageviews > 0 {
		p := fmt.Sprintf("encyclopedia lookups %s", human(c.Pageviews))
		if c.PageviewSpike > 1 {
			p += fmt.Sprintf(" (%.0f× the usual)", math.Round(c.PageviewSpike))
		}
		parts = append(parts, p)
	}
	if c.HNPoints > 0 {
		parts = append(parts, fmt.Sprintf("discussed by technologists (%d points)", c.HNPoints))
	}
	return strings.Join(parts, "; ")
}

func human(n int) string {
	switch {
	case n >= 1_000_000:
		return fmt.Sprintf("%.1fM", float64(n)/1e6)
	case n >= 1000:
		return fmt.Sprintf("%dk", n/1000)
	}
	return fmt.Sprint(n)
}

// EstimateTokens is a cheap estimate (~4 characters per token for English).
func EstimateTokens(s string) int { return len(s) / 4 }

// Render produces the writer's user message.
func (d Dossier) Render() string {
	var b strings.Builder
	fmt.Fprintf(&b, "<day date=\"%s\" weekday=\"%s\"/>\n\n", d.Date, d.Weekday)
	if len(d.Recent) > 0 {
		b.WriteString("<recent_days note=\"top stories of the preceding days, for continuity only\">\n")
		for _, r := range d.Recent {
			fmt.Fprintf(&b, "%s: %s\n", r.Date, strings.Join(r.Labels, "; "))
		}
		b.WriteString("</recent_days>\n\n")
	}
	b.WriteString("<stories note=\"ordered by how widely they were covered and noticed; you decide what matters\">\n")
	for _, s := range d.Stories {
		fmt.Fprintf(&b, "<story id=\"%d\" rank=\"%d\" section=\"%s\">\n<label>%s</label>\n", s.ID, s.Rank, esc(s.Section), esc(s.Label))
		if s.Coverage != "" {
			fmt.Fprintf(&b, "<coverage>%s</coverage>\n", esc(s.Coverage))
		}
		if len(s.Events) > 0 {
			b.WriteString("<events>\n")
			for _, e := range s.Events {
				b.WriteString("- " + esc(e) + "\n")
			}
			b.WriteString("</events>\n")
		}
		if s.Summary != "" {
			fmt.Fprintf(&b, "<brief>%s</brief>\n", esc(s.Summary))
		}
		if len(s.KeyFacts) > 0 {
			b.WriteString("<key_facts>\n")
			for _, f := range s.KeyFacts {
				b.WriteString("- " + esc(f) + "\n")
			}
			b.WriteString("</key_facts>\n")
		}
		if s.Contested != "" {
			fmt.Fprintf(&b, "<contested>%s</contested>\n", esc(s.Contested))
		}
		if s.Background != "" {
			fmt.Fprintf(&b, "<background note=\"encyclopedia text as it stood at the end of this day\">\n%s\n</background>\n", esc(s.Background))
		}
		for _, r := range s.Reports {
			fmt.Fprintf(&b, "<report note=\"excerpt from press coverage\">\n%s\n</report>\n", esc(r))
		}
		b.WriteString("</story>\n")
	}
	b.WriteString("</stories>\n")
	if len(d.AlsoNoted) > 0 {
		b.WriteString("\n<also_noted>\n")
		for _, a := range d.AlsoNoted {
			b.WriteString("- " + esc(a) + "\n")
		}
		b.WriteString("</also_noted>\n")
	}
	if len(d.Attention) > 0 {
		b.WriteString("\n<attention note=\"encyclopedia articles people suddenly looked up\">\n")
		for _, a := range d.Attention {
			b.WriteString("- " + esc(a) + "\n")
		}
		b.WriteString("</attention>\n")
	}
	if len(d.Tech) > 0 {
		b.WriteString("\n<technologists note=\"most discussed links among technologists\">\n")
		for _, a := range d.Tech {
			b.WriteString("- " + esc(a) + "\n")
		}
		b.WriteString("</technologists>\n")
	}
	if d.Research != "" {
		b.WriteString("\n<field_reports note=\"reporting gathered from the web for this day by your research desk; same grounding rules, never name outlets\">\n")
		b.WriteString(esc(d.Research))
		b.WriteString("\n</field_reports>\n")
	}
	fmt.Fprintf(&b, "\nWrite your entry for %s, %s, in your study of humanity. The subject is the species; this material is only the evidence. Pick the few threads that reveal the most about humans, speak as yourself, and do not write a news summary.", d.Weekday, d.Date)
	return b.String()
}

var escaper = strings.NewReplacer("<", "‹", ">", "›")

func esc(s string) string { return escaper.Replace(s) }
