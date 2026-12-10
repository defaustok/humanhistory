package feed

import (
	"encoding/json"
	"math"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/defaustok/humanhistory/server/internal/profile"
)

var now = time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-9 }

func story(id int64, title string, topics, entities []string, sig int, age time.Duration) Story {
	return Story{ID: id, Analysis: Analysis{Title: title, Summary: title + "."}, Topics: topics, Entities: entities,
		Significance: sig, LastSeen: now.Add(-age)}
}

// ---------- affinity ----------

func TestDecayHalvesEveryHalfLife(t *testing.T) {
	if !near(Decay(2, AffinityHalfLife), 1) || !near(Decay(2, 2*AffinityHalfLife), 0.5) || !near(Decay(2, 0), 2) || !near(Decay(2, -time.Hour), 2) {
		t.Fatal("decay")
	}
}

func TestDeltas(t *testing.T) {
	d := StoryDims{Topics: []string{"ai", "business"}, Entities: []string{"openai"}, Countries: []string{"US"}, Source: "techcrunch.com"}
	like := Deltas("like", "", d)
	if len(like) != 5 || like[Dim{"topic", "ai"}] != 1.0 || like[Dim{"source", "techcrunch.com"}] != 1.0 {
		t.Fatalf("like %v", like)
	}
	dis := Deltas("dislike", "topic", d)
	if len(dis) != 2 || dis[Dim{"topic", "ai"}] != -1.5 {
		t.Fatalf("dislike topic %v", dis)
	}
	if got := Deltas("dislike", "source", d); len(got) != 1 || got[Dim{"source", "techcrunch.com"}] != -1.5 {
		t.Fatalf("dislike source %v", got)
	}
	if got := Deltas("dislike", "country", d); len(got) != 1 || got[Dim{"country", "US"}] != -1.5 {
		t.Fatalf("dislike country %v", got)
	}
	if got := Deltas("dislike", "story", d); len(got) != 1 || got[Dim{"entity", "openai"}] != -1.5 {
		t.Fatalf("dislike story %v", got)
	}
	if got := Deltas("dislike", "other", d); len(got) != 5 {
		t.Fatalf("dislike other %v", got)
	}
	for sig, want := range map[string]float64{"open": 0.3, "dwell": 0.5, "save": 0.8, "hide": -1.0} {
		if got := Deltas(sig, "", d)[Dim{"entity", "openai"}]; !near(got, want) {
			t.Errorf("%s = %v", sig, got)
		}
	}
	if len(Deltas("impression", "", d)) != 0 {
		t.Fatal("impressions don't learn")
	}
	// Undo a like then like again = one like.
	net := Merge(Merge(nil, Deltas("like", "", d)), Negate(Deltas("like", "", d)))
	for k, v := range net {
		if v != 0 {
			t.Fatalf("undo left %v=%v", k, v)
		}
	}
	if ClampAffinity(9) != MaxAffinity || ClampAffinity(-9) != -MaxAffinity {
		t.Fatal("clamp")
	}
}

func TestAffinitiesTop(t *testing.T) {
	a := Affinities{{"topic", "ai"}: 3, {"entity", "x"}: 1, {"topic", "crypto"}: -2, {"source", "s"}: -0.5}
	pos, neg := a.Top(1)
	if len(pos) != 1 || pos[0].Key != "ai" || len(neg) != 1 || neg[0].Key != "crypto" {
		t.Fatalf("top %v %v", pos, neg)
	}
}

// ---------- candidates ----------

func TestMatchInterests(t *testing.T) {
	interests := []profile.Interest{
		{ID: 1, Kind: "topic", TopicKey: "ai"},
		{ID: 2, Kind: "custom", Label: "Формула 1", Keywords: []string{"Formula 1", "Grand Prix"}},
		{ID: 3, Kind: "custom", Label: "OpenAI"},
	}
	s := story(10, "Verstappen wins the Abu Dhabi Grand Prix", []string{"sports"}, []string{"max verstappen"}, 50, time.Hour)
	if id, sc := MatchInterests(s, interests); id != 2 || sc != 1 {
		t.Fatalf("grand prix: %d %v", id, sc)
	}
	s2 := story(11, "OpenAI releases a new model", []string{"ai", "technology"}, []string{"openai"}, 60, time.Hour)
	if id, sc := MatchInterests(s2, interests); id != 3 || sc != 1.25 {
		t.Fatalf("openai: custom must win over topic, got %d %v", id, sc)
	}
	s3 := story(12, "Rain expected in Lisbon", []string{"climate"}, nil, 10, time.Hour)
	if id, sc := MatchInterests(s3, interests); id != 0 || sc != 0 {
		t.Fatalf("no match: %d %v", id, sc)
	}
	// Plural/singular forms match through stemming.
	s4 := story(13, "Grand Prixs calendar grows", nil, nil, 10, time.Hour)
	if id, _ := MatchInterests(s4, []profile.Interest{{ID: 9, Kind: "custom", Label: "grand prix"}}); id != 9 {
		t.Fatal("stemmed match")
	}
}

func TestScoreComponents(t *testing.T) {
	r := Reader{
		Profile:    profile.Profile{Language: "uk", Country: "UA"},
		Interests:  []profile.Interest{{ID: 1, Kind: "topic", TopicKey: "ai"}},
		Affinities: Affinities{{"topic", "ai"}: 1, {"entity", "openai"}: 0.5, {"topic", "crypto"}: -2},
	}
	s := story(1, "OpenAI opens Kyiv office", []string{"ai"}, []string{"openai"}, 60, 8*time.Hour)
	s.Countries = []string{"UA"}
	s.Langs = []string{"eng", "ukr"}
	c := Score(s, r, now)
	want := ScoreParts{Interest: 3, Significance: 0.9, Freshness: 0.5, Home: 0.6, Language: 0.2, Affinity: 0.75}
	if !near(c.Parts.Interest, want.Interest) || !near(c.Parts.Significance, want.Significance) || !near(c.Parts.Freshness, want.Freshness) ||
		c.Parts.Home != want.Home || c.Parts.Language != want.Language || !near(c.Parts.Affinity, want.Affinity) || c.Parts.Penalty != 0 {
		t.Fatalf("parts %+v", c.Parts)
	}
	if !near(c.Score, 3+0.9+0.5+0.6+0.2+0.75) || c.InterestID != 1 {
		t.Fatalf("score %v interest %d", c.Score, c.InterestID)
	}
	crypto := story(2, "Bitcoin falls", []string{"crypto"}, nil, 60, 0)
	cc := Score(crypto, r, now)
	if cc.Parts.Penalty != DislikePenalty || !near(cc.Parts.Affinity, -1) {
		t.Fatalf("disliked topic: %+v", cc.Parts)
	}
}

func TestAffinityIsClipped(t *testing.T) {
	a := Affinities{}
	var ents []string
	for _, e := range []string{"a", "b", "c", "d", "e", "f", "g", "h"} {
		a[Dim{"entity", e}] = 5
		ents = append(ents, e)
	}
	if got, _ := AffinityScore(Story{Entities: ents}, a); got != AffinityClip {
		t.Fatalf("clip %v", got)
	}
}

func TestRankOrdersAndLimits(t *testing.T) {
	r := Reader{Interests: []profile.Interest{{ID: 1, Kind: "topic", TopicKey: "space"}}}
	stories := []Story{
		story(1, "Old minor story", []string{"food"}, nil, 10, 40*time.Hour),
		story(2, "Rocket launch", []string{"space"}, nil, 40, 2*time.Hour),
		story(3, "Major world news", []string{"world"}, nil, 95, time.Hour),
		story(4, "Fresh minor", []string{"food"}, nil, 5, 0),
	}
	got := Rank(stories, r, now, 3)
	if len(got) != 3 || got[0].ID != 2 || got[1].ID != 3 {
		t.Fatalf("rank %v %v %v", got[0].ID, got[1].ID, got[2].ID)
	}
	if Freshness(now.Add(time.Hour), now) != 1 {
		t.Fatal("future last_seen counts as fresh")
	}
}

// ---------- curate ----------

func TestValidatePicks(t *testing.T) {
	cands := []Candidate{
		{Story: Story{ID: 1, PrevVersion: 0}, InterestID: 7},
		{Story: Story{ID: 2, PrevVersion: 1}},
		{Story: Story{ID: 3}}, {Story: Story{ID: 4}}, {Story: Story{ID: 5}},
	}
	interests := []profile.Interest{{ID: 7}, {ID: 8}}
	var raw rawPicks
	_ = json.Unmarshal([]byte(`{"picks":[
		{"story_id":1,"interest_id":0,"headline":" H1 ","bottom_line":" B1 ","for_you":"F1","priority":"top","what_changed":"not an update",
		 "next":[{"text":"Rates fall","horizon":"months","likelihood":"likely"},{"text":"x","horizon":"soon","likelihood":"likely"},
		         {"text":"Talks","horizon":"weeks","likelihood":"possible"},{"text":"Third","horizon":"years","likelihood":"unlikely"}]},
		{"story_id":99,"interest_id":7,"headline":"x","bottom_line":"y","for_you":"","priority":"top"},
		{"story_id":1,"interest_id":7,"headline":"dup","bottom_line":"dup","for_you":"","priority":"normal"},
		{"story_id":2,"interest_id":42,"headline":"H2","bottom_line":"B2","for_you":"F2","priority":"top","what_changed":" A vote is set. "},
		{"story_id":3,"interest_id":8,"headline":"H3","bottom_line":"B3","for_you":"","priority":"top"},
		{"story_id":4,"interest_id":8,"headline":"H4","bottom_line":"B4","for_you":"","priority":"top"},
		{"story_id":5,"interest_id":8,"headline":"","bottom_line":"B5","for_you":"","priority":"normal"}
	]}`), &raw)
	got := ValidatePicks(raw.Picks, cands, interests)
	if len(got) != 4 {
		t.Fatalf("picks %d: %+v", len(got), got)
	}
	if got[0].Headline != "H1" || got[0].BottomLine != "B1" || got[0].InterestID != 7 || got[0].Version != 1 || got[0].Priority != "top" {
		t.Fatalf("first %+v", got[0])
	}
	if len(got[0].Next) != 2 || got[0].Next[1].Text != "Talks" || got[0].WhatChanged != "" {
		t.Fatalf("next keeps 2 valid items, what_changed only on updates: %+v", got[0])
	}
	if got[1].InterestID != 0 || got[1].Version != 2 || got[1].WhatChanged != "A vote is set." || got[1].Next == nil {
		t.Fatalf("unknown interest dropped, update version: %+v", got[1])
	}
	if got[3].Priority != "normal" {
		t.Fatal("at most 3 top picks")
	}
}

func TestExplainRequests(t *testing.T) {
	picks := []Pick{
		{StoryID: 1, Priority: "top"},
		{StoryID: 2, Priority: "normal", Basis: Story{Explainer: &Explainer{WhatHappened: "x"}}},
		{StoryID: 3, Priority: "normal"},
	}
	got := ExplainRequests(picks)
	want := []ExplainRequest{{StoryID: 1, Top: true}, {StoryID: 3}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v", got)
	}
}

func TestExplainerChanged(t *testing.T) {
	e := &Explainer{WhatChanged: "A vote is set."}
	cases := []struct {
		name string
		s    Story
		want bool
	}{
		{"newer explainer with what_changed", Story{PrevVersion: 1, Explainer: e, ExplainerVersion: 2, BasisExplainer: 1}, true},
		{"card written from it", Story{PrevVersion: 1, Explainer: e, ExplainerVersion: 2, BasisExplainer: 2}, false},
		{"first explainer", Story{PrevVersion: 1, Explainer: &Explainer{}, ExplainerVersion: 1}, false},
		{"not in the feed", Story{Explainer: e, ExplainerVersion: 2}, false},
	}
	for _, c := range cases {
		if got := c.s.ExplainerChanged(); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
}

func TestCurateInputAndPrompt(t *testing.T) {
	r := Reader{
		Profile: profile.Profile{Language: "ru", Country: "UA", Style: "context", Memo: "You follow AI startups."},
		Interests: []profile.Interest{{ID: 1, Kind: "topic", TopicKey: "ai"},
			{ID: 2, Kind: "custom", Label: "Формула 1", Keywords: []string{"Formula 1"}}},
	}
	upd := Candidate{Story: story(5, "Talks resume", []string{"world"}, nil, 70, 3*time.Hour), InterestID: 1}
	upd.PrevVersion = 1
	upd.Analysis.NewFacts = []string{"Second round set for Friday"}
	upd.Analysis.Facts = []string{"Talks began Monday"}
	upd.Analysis.Next = []Next{{Text: "A deal is signed", Horizon: "weeks", Likelihood: "possible"}}
	explained := Candidate{Story: story(6, "Rates cut", []string{"markets"}, nil, 80, time.Hour)}
	explained.PrevVersion, explained.BasisExplainer, explained.ExplainerVersion = 1, 1, 2
	explained.Explainer = &Explainer{WhatHappened: "The bank cut rates.", WhyItMatters: "Loans get cheaper.",
		Consequences: []Consequence{{Text: "Mortgages fall", Horizon: "months", Likelihood: "likely", Who: "borrowers"}},
		WhatChanged:  "A second cut followed."}
	in := CurateInput(r, []Candidate{upd, explained}, now)
	for _, want := range []string{"language: Russian (ru)", "home country: Ukraine (UA)", "style: context", "id 2: \"Формула 1\"",
		"means: Formula 1", "You follow AI startups.", `<story id="5" age="3h"`, `update="true"`, "new_fact: Second round set for Friday",
		`matches_interest="1"`, "next (possible, weeks): A deal is signed",
		"what_happened: The bank cut rates.", "consequence (likely, months; affects borrowers): Mortgages fall",
		"what_changed: A second cut followed."} {
		if !strings.Contains(in, want) {
			t.Fatalf("input missing %q:\n%s", want, in)
		}
	}
	if _, after, _ := strings.Cut(in, `<story id="6"`); strings.Contains(after, "summary: ") {
		t.Fatalf("an explained story shows no triage:\n%s", in)
	}
	if !strings.Contains(CurateSystemPrompt(), "- story: ") {
		t.Fatal("style presets missing")
	}
}

// ---------- memo ----------

func TestCleanMemo(t *testing.T) {
	long := strings.Repeat("word ", 200)
	if got := CleanMemo(long); len(strings.Fields(got)) > MemoMaxWords+1 {
		t.Fatalf("words %d", len(strings.Fields(got)))
	}
	if got := CleanMemo("  You follow AI.\r\n\r\n  You skip   crypto. "); got != "You follow AI.\nYou skip crypto." {
		t.Fatalf("clean %q", got)
	}
	if got := CleanMemo(strings.Repeat("я", 2000)); len([]rune(got)) != MemoMaxChars {
		t.Fatalf("chars %d", len([]rune(got)))
	}
}

func TestMemoInput(t *testing.T) {
	in := MemoInput(MemoMaterial{
		Current: "You follow AI.", UserWritten: "I live in Kyiv.", Tunes: []string{"less crypto"},
		Reactions: []Reaction{{Kind: "dislike", Reason: "topic", Title: "Bitcoin falls"}},
		Liked:     []Weighted{{Dim{"topic", "ai"}, 2}}, Disliked: []Weighted{{Dim{"topic", "crypto"}, -1.5}},
	})
	for _, want := range []string{"You follow AI.", "I live in Kyiv.", "- less crypto", "dislike (reason: topic): Bitcoin falls", `+ topic "ai" 2.0`, `- topic "crypto" -1.5`} {
		if !strings.Contains(in, want) {
			t.Fatalf("missing %q:\n%s", want, in)
		}
	}
	if !strings.Contains(MemoInput(MemoMaterial{}), "(none)") {
		t.Fatal("empty material")
	}
}

// ---------- interest resolver ----------

func TestCleanTerms(t *testing.T) {
	kw, uris := CleanTerms([]string{"Formula 1", "formula 1", "\"Grand Prix\"", "Fédération Internationale de l'Automobile racing", "F1", "extra"},
		[]string{"formula One", "Bad/Title", "Max Verstappen", "Lewis Hamilton", "Fourth"}, "Формула 1")
	if strings.Join(kw, "|") != "Formula 1|Grand Prix|F1" {
		t.Fatalf("keywords %v", kw)
	}
	if len(uris) != 3 || uris[0] != "http://en.wikipedia.org/wiki/Formula_One" || uris[1] != "http://en.wikipedia.org/wiki/Max_Verstappen" {
		t.Fatalf("uris %v", uris)
	}
	if kw, _ := CleanTerms(nil, nil, "  Champions   League "); len(kw) != 1 || kw[0] != "Champions League" {
		t.Fatalf("fallback %v", kw)
	}
	if kw, _ := CleanTerms(nil, nil, "news about the european space agency budget"); len(kw) != 0 {
		t.Fatalf("long label must not become a keyword: %v", kw)
	}
}

// ---------- cursor ----------

func TestCursorRoundTrip(t *testing.T) {
	c := Cursor{CreatedAt: time.Date(2026, 12, 10, 12, 3, 0, 123456000, time.UTC), ID: 501}
	got, err := DecodeCursor(c.Encode())
	if err != nil || !got.CreatedAt.Equal(c.CreatedAt) || got.ID != 501 {
		t.Fatalf("round trip %+v %v", got, err)
	}
	for _, bad := range []string{"", "!!", "bm9jb2xvbg"} {
		if _, err := DecodeCursor(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
	if InterestLabel("topic", "ai", "x", "ru") != "Искусственный интеллект" || InterestLabel("custom", "", "Формула 1", "en") != "Формула 1" {
		t.Fatal("interest label")
	}
}
