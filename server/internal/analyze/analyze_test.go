package analyze

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/llm"
)

func TestSanitizeClampsAndFilters(t *testing.T) {
	var r rawStory
	raw := `{"story_id": 7, "title": " Riots displace thousands in Papua ", "summary": "Thousands fled.",
		"facts": ["5,100 evacuated", "5,100 evacuated", "", "a", "b", "c", "d", "e"], "new_facts": [],
		"why": " Unrest  spreads. ", "kind": "breaking", "topics": ["conflicts", "nonsense", "world", "society", "politics"],
		"next": [{"text": "Troops deploy", "horizon": "days", "likelihood": "likely"},
		         {"text": "Bad label", "horizon": "decades", "likelihood": "likely"},
		         {"text": " ", "horizon": "weeks", "likelihood": "possible"},
		         {"text": "Talks open", "horizon": "weeks", "likelihood": "possible"},
		         {"text": "Third", "horizon": "years", "likelihood": "unlikely"}],
		"entities": ["Papua", "papua", "TNI ", "Indonesia"], "countries": ["id", "IDN", "Indonesia", "AU"], "significance": 140}`
	if err := json.Unmarshal([]byte(raw), &r); err != nil {
		t.Fatal(err)
	}
	o, ok := Sanitize(r)
	if !ok {
		t.Fatal("should be usable")
	}
	if o.Analysis.Title != "Riots displace thousands in Papua" || o.Analysis.Kind != "news" || o.Significance != 100 {
		t.Fatalf("analysis %+v sig %d", o.Analysis, o.Significance)
	}
	if len(o.Analysis.Facts) != 5 || o.Analysis.Facts[0] != "5,100 evacuated" {
		t.Fatalf("facts %v", o.Analysis.Facts)
	}
	if o.Analysis.Why != "Unrest spreads." {
		t.Fatalf("why %q", o.Analysis.Why)
	}
	if len(o.Analysis.Next) != 2 || o.Analysis.Next[0].Text != "Troops deploy" || o.Analysis.Next[1].Text != "Talks open" {
		t.Fatalf("next %+v", o.Analysis.Next)
	}
	if strings.Join(o.Topics, ",") != "conflicts,world,society" {
		t.Fatalf("topics %v", o.Topics)
	}
	if strings.Join(o.Entities, ",") != "papua,tni,indonesia" {
		t.Fatalf("entities %v", o.Entities)
	}
	if strings.Join(o.Countries, ",") != "ID,AU" {
		t.Fatalf("countries %v", o.Countries)
	}
	if _, ok := Sanitize(rawStory{StoryID: 1, Title: "x"}); ok {
		t.Fatal("missing summary must be rejected")
	}
	if o, _ := Sanitize(rawStory{Title: "x", Summary: "y", Significance: -5}); o.Significance != 0 || o.Topics == nil || o.Countries == nil {
		t.Fatalf("zero values: %+v", o)
	}
}

func TestParseKeepsOnlyAskedStories(t *testing.T) {
	resp := rawResponse{Stories: []rawStory{
		{StoryID: 1, Title: "a", Summary: "b"},
		{StoryID: 99, Title: "c", Summary: "d"},
		{StoryID: 2, Title: "", Summary: "d"},
	}}
	got := Parse(resp, []Input{{ID: 1}, {ID: 2}})
	if len(got) != 1 || got[1].Analysis.Title != "a" {
		t.Fatalf("got %+v", got)
	}
}

func TestMaterialAndChunks(t *testing.T) {
	in := []Input{{ID: 5, ArticleCount: 9, Prev: &feed.Analysis{Summary: "old", Facts: []string{"f1"}},
		Articles: []ArticleText{{Source: "The Jakarta Post", Lang: "eng", Title: "A <b>title</b>", Body: strings.Repeat("word ", 400)}}}}
	m := Material(in)
	for _, want := range []string{`<story id="5" articles="9">`, "<previous>", "fact: f1", `source="The Jakarta Post"`, "A &lt;b&gt;title&lt;/b&gt;"} {
		if !strings.Contains(m, want) {
			t.Fatalf("material missing %q:\n%s", want, m)
		}
	}
	if n := strings.Count(m, "word"); n != WordsPerArticle {
		t.Fatalf("body words = %d", n)
	}
	ch := Chunks(make([]Input, 17), ChunkSize)
	if len(ch) != 3 || len(ch[2]) != 1 {
		t.Fatalf("chunks %d", len(ch))
	}
	if !strings.Contains(SystemPrompt(), "- ai: ") {
		t.Fatal("system prompt lacks the catalog")
	}
}

// fakeLLM answers with canned JSON per call; a story listed in refuse makes a call containing it fail.
type fakeLLM struct {
	calls  int
	refuse int64
}

func (f *fakeLLM) JSON(_ context.Context, call llm.Call, out any) error {
	f.calls++
	if f.refuse != 0 && strings.Contains(call.User, `<story id="`+itoa(f.refuse)+`"`) {
		return llm.ErrRefused
	}
	var resp rawResponse
	for _, line := range strings.Split(call.User, "\n") {
		if strings.HasPrefix(line, `<story id="`) {
			id := line[len(`<story id="`):strings.Index(line, `" `)]
			resp.Stories = append(resp.Stories, rawStory{StoryID: atoi(id), Title: "T" + id, Summary: "S", Kind: "news", Topics: []string{"world"}})
		}
	}
	b, _ := json.Marshal(resp)
	return json.Unmarshal(b, out)
}

func itoa(n int64) string { b, _ := json.Marshal(n); return string(b) }
func atoi(s string) int64 {
	var n int64
	_ = json.Unmarshal([]byte(s), &n)
	return n
}

func TestRefusedChunkIsRetriedStoryByStory(t *testing.T) {
	f := &fakeLLM{refuse: 3}
	a := &Analyzer{LLM: f, Model: "m", Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	chunk := []Input{{ID: 1}, {ID: 2}, {ID: 3}}
	got, calls, err := a.analyzeChunk(context.Background(), "sys", chunk)
	if err != nil {
		t.Fatal(err)
	}
	if calls != 4 || len(got) != 2 || got[1].Analysis.Title != "T1" {
		t.Fatalf("calls %d got %+v", calls, got)
	}
	if _, ok := got[3]; ok {
		t.Fatal("refused story must be left out")
	}
}

func TestOtherErrorsFailTheRun(t *testing.T) {
	a := &Analyzer{LLM: errLLM{}, Model: "m", Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	if _, _, err := a.analyzeChunk(context.Background(), "sys", []Input{{ID: 1}, {ID: 2}}); err == nil {
		t.Fatal("expected error")
	}
}

type errLLM struct{}

func (errLLM) JSON(context.Context, llm.Call, any) error { return errors.New("boom") }
