package feed

import (
	"strings"
	"testing"
)

func TestCatalogMatchesContract(t *testing.T) {
	wantTopics := "world politics conflicts business markets startups technology ai science space health climate energy law society education culture entertainment gaming sports cars travel food crypto"
	var keys []string
	for _, tp := range Topics {
		keys = append(keys, tp.Key)
		if tp.Label.EN == "" || tp.Label.RU == "" || tp.Hint == "" {
			t.Errorf("topic %s is missing a label or hint", tp.Key)
		}
	}
	if got := strings.Join(keys, " "); got != wantTopics {
		t.Fatalf("topics = %s", got)
	}
	var styles []string
	for _, s := range Styles {
		styles = append(styles, s.Key)
		if s.Description.EN == "" || s.Description.RU == "" || s.Instructions == "" {
			t.Errorf("style %s incomplete", s.Key)
		}
	}
	if got := strings.Join(styles, " "); got != "brief context simple story" {
		t.Fatalf("styles = %s", got)
	}
	var langs []string
	for _, l := range Languages {
		langs = append(langs, l.Code)
	}
	if got := strings.Join(langs, " "); got != "en ru uk es de fr pt it pl tr ar zh ja" {
		t.Fatalf("languages = %s", got)
	}
}

func TestCountries(t *testing.T) {
	if len(Countries) < 60 {
		t.Fatalf("only %d countries", len(Countries))
	}
	for code, c := range Countries {
		if n, ok := NormalizeCountry(code); !ok || n != code {
			t.Errorf("bad code %q", code)
		}
		if !strings.HasPrefix(c.URI, "http://en.wikipedia.org/wiki/") || strings.Contains(c.URI, " ") || c.Name == "" {
			t.Errorf("bad country %s: %+v", code, c)
		}
	}
	if Countries["UA"].URI != "http://en.wikipedia.org/wiki/Ukraine" {
		t.Fatal("UA uri")
	}
}

func TestLookups(t *testing.T) {
	if _, ok := TopicByKey("ai"); !ok {
		t.Fatal("ai topic")
	}
	if _, ok := TopicByKey("nope"); ok {
		t.Fatal("unknown topic accepted")
	}
	if s, ok := StyleByKey("zzz"); ok || s.Key != "brief" {
		t.Fatal("style fallback")
	}
	if l, ok := LanguageByCode("ja"); !ok || l.ER != "" {
		t.Fatal("ja has no Event Registry code")
	}
	if c, ok := NormalizeCountry(" ua "); !ok || c != "UA" {
		t.Fatal("normalize")
	}
	if _, ok := NormalizeCountry("Ukraine"); ok {
		t.Fatal("non alpha-2 accepted")
	}
	if Text(Text{EN: "a", RU: "б"}).In("uk") != "a" {
		t.Fatal("fallback to English")
	}
}
