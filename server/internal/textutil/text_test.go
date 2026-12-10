package textutil

import "testing"

func TestCanonicalURL(t *testing.T) {
	got := CanonicalURL("http://WWW.Example.com/a/b/?utm_source=x&b=2&a=1#frag")
	want := "https://www.example.com/a/b?a=1&b=2"
	if got != want {
		t.Fatalf("got %s want %s", got, want)
	}
}

func TestSlugTokens(t *testing.T) {
	toks := SlugTokens("https://example.com/world/2023/10/07/israel-hamas-attack-gaza-live-updates-a1b2c3d4.html")
	set := Set(toks)
	for _, w := range []string{"israel", "hama", "attack", "gaza"} {
		if !set[w] {
			t.Fatalf("missing %q in %v", w, toks)
		}
	}
	if set["live"] || set["world"] || set["2023"] {
		t.Fatalf("noise kept: %v", toks)
	}
}

func TestTokensAndTruncate(t *testing.T) {
	if got := Tokens("The elections were held in France"); len(got) != 3 {
		t.Fatalf("tokens %v", got)
	}
	if TruncateWords("a b c d", 2) != "a b …" {
		t.Fatal("truncate")
	}
}

func TestSentence(t *testing.T) {
	for in, want := range map[string]string{
		"makes its stability uncertain.P":    "makes its stability uncertain.",
		"could prompt responses from NATO..": "could prompt responses from NATO.",
		"limited broader consequences.PM":    "limited broader consequences.",
		"  spaced   out. ":                   "spaced out.",
		"Prices rose 3% in the U.S.":         "Prices rose 3% in the U.S.",
		"No final period":                    "No final period",
	} {
		if got := Sentence(in); got != want {
			t.Errorf("Sentence(%q) = %q, want %q", in, got, want)
		}
	}
}
