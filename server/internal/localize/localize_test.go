package localize

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

var original = feed.Explainer{
	WhatHappened: "The vote passed.", WhyItMatters: "It changes the coalition.",
	Consequences: []feed.Consequence{{Text: "A new government", Horizon: "weeks", Likelihood: "likely", Who: "voters"},
		{Text: "A court challenge", Horizon: "months", Likelihood: "possible", Who: "the courts"}},
	Context: []string{"Background."}, Terms: []feed.Term{{Term: "Knesset", Plain: "Israel's parliament."}},
	Watch: []string{"Thursday's vote."}, Unclear: []string{}, WhatChanged: "",
}

var originalBriefing = feed.Briefing{
	Summary: "Chips and power shape AI.",
	Forces: []feed.Force{{Title: "Export controls bite", Explanation: "Prices rise.", Trend: "rising", StoryIDs: []int64{1, 2}},
		{Title: "Energy limits", Explanation: "Grids strain.", Trend: "steady", StoryIDs: []int64{3}}},
	Changed: []string{"New rule."}, Watch: []string{},
	StoryTitles: []feed.StoryTitle{{StoryID: 1, Title: "Chips cost more"}, {StoryID: 2, Title: "Resellers raided"}, {StoryID: 3, Title: "Grid strain"}},
}

func ru(s string) string { return "RU " + s }

// translate is what a well-behaved model returns: every text prefixed, labels deliberately wrong.
func translate(e feed.Explainer) feed.Explainer {
	out := feed.Explainer{WhatHappened: ru(e.WhatHappened), WhyItMatters: ru(e.WhyItMatters), WhatChanged: "RU invented change",
		Context: []string{}, Watch: []string{}, Unclear: []string{}}
	for _, c := range e.Consequences {
		out.Consequences = append(out.Consequences, feed.Consequence{Text: ru(c.Text), Horizon: "years", Likelihood: "unlikely", Who: ru(c.Who)})
	}
	for _, t := range e.Terms {
		out.Terms = append(out.Terms, feed.Term{Term: ru(t.Term), Plain: ru(t.Plain)})
	}
	for _, s := range e.Context {
		out.Context = append(out.Context, ru(s))
	}
	for _, s := range e.Watch {
		out.Watch = append(out.Watch, ru(s))
	}
	return out
}

func TestMergeExplainer(t *testing.T) {
	got, ok := MergeExplainer(original, translate(original))
	if !ok {
		t.Fatal("faithful translation rejected")
	}
	if got.WhatHappened != "RU The vote passed." || got.Consequences[0].Horizon != "weeks" || got.Consequences[1].Likelihood != "possible" {
		t.Fatalf("labels must come from the original: %+v", got.Consequences)
	}
	if got.WhatChanged != "" {
		t.Fatal("a translation can't invent what_changed")
	}
	dropped := translate(original)
	dropped.Consequences = dropped.Consequences[:1]
	if _, ok := MergeExplainer(original, dropped); ok {
		t.Fatal("a dropped consequence must be rejected")
	}
	added := translate(original)
	added.Unclear = []string{"RU invented doubt"}
	if _, ok := MergeExplainer(original, added); ok {
		t.Fatal("an added item must be rejected")
	}
	withChange := original
	withChange.WhatChanged = "It passed."
	lost := translate(withChange)
	lost.WhatChanged = ""
	if _, ok := MergeExplainer(withChange, lost); ok {
		t.Fatal("a lost what_changed must be rejected")
	}
}

func TestMergeBriefing(t *testing.T) {
	tr := feed.Briefing{Summary: "RU summary", Changed: []string{"RU new rule."}, Watch: []string{},
		Forces: []feed.Force{{Title: "RU f1", Explanation: "RU e1", Trend: "easing", StoryIDs: []int64{99}},
			{Title: "RU f2", Explanation: "RU e2", Trend: "easing"}},
		StoryTitles: []feed.StoryTitle{{StoryID: 7, Title: "RU t1"}, {StoryID: 8, Title: ""}, {StoryID: 9, Title: "RU t3"}}}
	got, ok := MergeBriefing(originalBriefing, tr)
	if !ok {
		t.Fatal("faithful briefing rejected")
	}
	if got.Forces[0].Trend != "rising" || fmt.Sprint(got.Forces[0].StoryIDs) != "[1 2]" || got.Forces[1].Title != "RU f2" {
		t.Fatalf("forces %+v", got.Forces)
	}
	if got.StoryTitles[0].StoryID != 1 || got.StoryTitles[1].Title != "Resellers raided" {
		t.Fatalf("titles %+v", got.StoryTitles)
	}
	tr.Forces = tr.Forces[:1]
	if _, ok := MergeBriefing(originalBriefing, tr); ok {
		t.Fatal("a dropped force must be rejected")
	}
}

func TestInput(t *testing.T) {
	in, err := Input(KindExplainer, original, Target{"ru", "simple"})
	if err != nil || !strings.Contains(in, `<target language="Russian" code="ru" style="simple" />`) ||
		!strings.Contains(in, `<original kind="explainer">`) || !strings.Contains(in, `"what_happened": "The vote passed."`) {
		t.Fatalf("input %v:\n%s", err, in)
	}
}

// fakeLLM translates the original in the request, or fails as told.
type fakeLLM struct {
	calls int
	err   error
	drop  bool // drop a consequence (structure mismatch)
}

func (f *fakeLLM) JSON(_ context.Context, call llm.Call, out any) error {
	f.calls++
	if f.err != nil {
		return f.err
	}
	raw := call.User[strings.Index(call.User, "\n{")+1 : strings.LastIndex(call.User, "}")+1]
	var res any
	if strings.Contains(call.User, `kind="explainer"`) {
		var e feed.Explainer
		_ = json.Unmarshal([]byte(raw), &e)
		tr := translate(e)
		if f.drop {
			tr.Consequences = tr.Consequences[:1]
		}
		res = tr
	} else {
		var b feed.Briefing
		_ = json.Unmarshal([]byte(raw), &b)
		b.Summary = ru(b.Summary)
		res = b
	}
	data, _ := json.Marshal(res)
	return json.Unmarshal(data, out)
}

func seed(t *testing.T, st *store.Store) (storyID, briefingID int64) {
	t.Helper()
	ctx := context.Background()
	b, _ := json.Marshal(original)
	if err := st.Pool.QueryRow(ctx, `INSERT INTO stories (event_uri) VALUES ('loc') RETURNING id`).Scan(&storyID); err != nil {
		t.Fatal(err)
	}
	for v := 1; v <= 2; v++ {
		if _, err := st.Pool.Exec(ctx, `INSERT INTO story_explainers (story_id, version, content) VALUES ($1, $2, $3)`, storyID, v, b); err != nil {
			t.Fatal(err)
		}
	}
	bb, _ := json.Marshal(originalBriefing)
	if err := st.Pool.QueryRow(ctx, `INSERT INTO briefings (scope, version, content) VALUES ('topic:ai', 1, $1) RETURNING id`, bb).Scan(&briefingID); err != nil {
		t.Fatal(err)
	}
	return storyID, briefingID
}

func TestLocalizeCachesPerVersionLanguageAndStyle(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	storyID, briefingID := seed(t, st)
	f := &fakeLLM{}
	l := &Localizer{Pool: st.Pool, LLM: f, Model: "claude-haiku-5-5", Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	run := func(k Key) {
		t.Helper()
		if err := l.Run(ctx, k, false); err != nil {
			t.Fatal(err)
		}
	}
	ruContext := Key{KindExplainer, storyID, 1, Target{"ru", "context"}}
	run(ruContext)
	run(ruContext) // cached: no second call
	if f.calls != 1 {
		t.Fatalf("calls %d", f.calls)
	}
	run(Key{KindExplainer, storyID, 1, Target{"ru", "brief"}})
	run(Key{KindExplainer, storyID, 2, Target{"ru", "context"}})
	run(Key{KindExplainer, storyID, 1, Target{"en", "brief"}}) // English: nothing to write
	if f.calls != 3 {
		t.Fatalf("calls %d, want one per (version, lang, style)", f.calls)
	}
	var views int
	_ = st.Pool.QueryRow(ctx, `SELECT count(*) FROM explainer_views WHERE story_id = $1`, storyID).Scan(&views)
	if views != 3 {
		t.Fatalf("views %d", views)
	}

	v, err := ExplainerView(ctx, st.Pool, storyID, 1, original, Target{"ru", "context"})
	if err != nil || v == nil || v.WhatHappened != "RU The vote passed." || v.Consequences[0].Horizon != "weeks" {
		t.Fatalf("ru view %+v %v", v, err)
	}
	if v, _ := ExplainerView(ctx, st.Pool, storyID, 1, original, Target{"en", "story"}); v == nil || v.WhatHappened != "The vote passed." {
		t.Fatal("English readers get the original")
	}
	if v, err := ExplainerView(ctx, st.Pool, storyID, 1, original, Target{"ru", "simple"}); v != nil || err != nil {
		t.Fatalf("unwritten view %v %v", v, err)
	}

	run(Key{Kind: KindBriefing, ID: briefingID, Target: Target{"ru", "context"}})
	bv, err := BriefingView(ctx, st.Pool, briefingID, originalBriefing, Target{"ru", "context"})
	if err != nil || bv == nil || bv.Summary != "RU Chips and power shape AI." {
		t.Fatalf("briefing view %+v %v", bv, err)
	}

	// A structure mismatch is retried; on the last try (or a refusal) the English original is stored instead.
	f.drop = true
	uk := Key{KindExplainer, storyID, 1, Target{"uk", "simple"}}
	if err := l.Run(ctx, uk, false); !errors.Is(err, ErrMismatch) {
		t.Fatalf("mismatch: %v", err)
	}
	if err := l.Run(ctx, uk, true); err != nil {
		t.Fatal(err)
	}
	f.drop, f.err = false, llm.ErrRefused
	if err := l.Run(ctx, Key{KindExplainer, storyID, 1, Target{"de", "brief"}}, false); err != nil {
		t.Fatal(err)
	}
	var originals int
	_ = st.Pool.QueryRow(ctx, `SELECT count(*) FROM explainer_views WHERE model = 'original' AND content->>'what_happened' = 'The vote passed.'`).Scan(&originals)
	if originals != 2 {
		t.Fatalf("English fallbacks %d", originals)
	}
	f.err = llm.ErrDeferred
	if err := l.Run(ctx, Key{KindExplainer, storyID, 1, Target{"fr", "brief"}}, true); !errors.Is(err, llm.ErrDeferred) {
		t.Fatalf("over budget is not a failure: %v", err)
	}
}

// cyrillic is a Russian rendering of original with extra appended to what_happened.
func cyrillic(extra string) feed.Explainer {
	return feed.Explainer{WhatHappened: "Голосование прошло " + extra, WhyItMatters: "Это меняет коалицию.",
		Consequences: []feed.Consequence{{Text: "Новое правительство", Horizon: "weeks", Likelihood: "likely", Who: "избиратели"},
			{Text: "Иск в суде", Horizon: "months", Likelihood: "possible", Who: "суды"}},
		Context: []string{"Предыстория."}, Terms: []feed.Term{{Term: "Кнессет", Plain: "Парламент Израиля."}},
		Watch: []string{"Голосование в четверг."}, Unclear: []string{}}
}

func TestStrayWords(t *testing.T) {
	if got := StrayWords(original, cyrillic("")); len(got) != 0 {
		t.Fatalf("labels are not stray: %v", got)
	}
	got := StrayWords(original, cyrillic("Actually Дök-су и Knesset"))
	if fmt.Sprint(got) != "[Actually Дök]" {
		t.Fatalf("stray %v (Knesset is in the original)", got)
	}
	if got := StrayWords(original, translate(original)); got != nil {
		t.Fatalf("a Latin-script translation has no stray words: %v", got)
	}
}

// strayLLM answers in Russian, with a stray English word on its first call.
type strayLLM struct{ calls int }

func (s *strayLLM) JSON(_ context.Context, _ llm.Call, out any) error {
	s.calls++
	extra := ""
	if s.calls == 1 {
		extra = "Actually"
	}
	data, _ := json.Marshal(cyrillic(extra))
	return json.Unmarshal(data, out)
}

func TestLocalizeRetriesStrayWords(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	storyID, _ := seed(t, st)
	f := &strayLLM{}
	l := &Localizer{Pool: st.Pool, LLM: f, Model: "claude-haiku-5-5", Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	if err := l.Run(ctx, Key{KindExplainer, storyID, 1, Target{"ru", "brief"}}, false); err != nil {
		t.Fatal(err)
	}
	v, err := ExplainerView(ctx, st.Pool, storyID, 1, original, Target{"ru", "brief"})
	if err != nil || v == nil || f.calls != 2 || strings.Contains(v.WhatHappened, "Actually") {
		t.Fatalf("calls %d view %+v %v", f.calls, v, err)
	}
}

func TestStoryTargets(t *testing.T) {
	st := testdb.New(t)
	ctx := context.Background()
	storyID, _ := seed(t, st)
	add := func(email, lang, style string, hidden bool) {
		uid, _ := testdb.User(t, st, email, true)
		if _, err := st.Pool.Exec(ctx, `UPDATE profiles SET language = $2, style = $3 WHERE user_id = $1`, uid, lang, style); err != nil {
			t.Fatal(err)
		}
		if _, err := st.Pool.Exec(ctx, `INSERT INTO feed_items (user_id, story_id, headline, body, hidden) VALUES ($1, $2, 'h', 'b', $3)`,
			uid, storyID, hidden); err != nil {
			t.Fatal(err)
		}
	}
	add("a@x.com", "ru", "context", false)
	add("b@x.com", "ru", "context", false)
	add("c@x.com", "uk", "brief", false)
	add("d@x.com", "en", "simple", false)
	add("e@x.com", "de", "story", true)
	got, err := StoryTargets(ctx, st.Pool, storyID)
	if err != nil || fmt.Sprint(got) != "[{ru context} {uk brief}]" {
		t.Fatalf("targets %v %v", got, err)
	}
}
