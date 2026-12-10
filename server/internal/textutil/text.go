// Package textutil holds tokenisation, stemming, URL canonicalisation and small text helpers.
package textutil

import (
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strings"
	"unicode"

	"github.com/kljensen/snowball/english"
)

var stop = toSet(`a about above after again against all also am an and any are as at be because been before being below
between both but by can could did do does doing down during each few for from further had has have having he her here
hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once
only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves
then there these they this those through to too under until up very was we were what when where which while who whom why
will with would you your yours yourself yourselves said says say new one two three first last year years day days
week weeks month months time people may might us via per amid among says told report reports reported according
including after over more than least least many much several including`)

var urlNoise = toSet(`www com org net html htm php asp aspx amp index news article articles story stories world live
update updates latest video videos watch photo photos gallery en us uk int section category topic topics tag tags
page pages opinion analysis blog blogs feature features local national politics business sport sports entertainment
science tech technology health life culture breaking content id print rss feed feeds amp_ utm`)

func toSet(s string) map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(s) {
		m[w] = true
	}
	return m
}

// Words splits text into lowercase alphanumeric words.
func Words(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
}

// Tokens returns stemmed, stopword-free tokens of length >= 3 (digits-only dropped).
func Tokens(s string) []string {
	var out []string
	for _, w := range Words(s) {
		if len(w) < 3 || stop[w] || isDigits(w) {
			continue
		}
		out = append(out, english.Stem(w, false))
	}
	return out
}

// SlugTokens returns stemmed tokens from a URL's path (its human-readable slug).
func SlugTokens(raw string) []string {
	u, err := url.Parse(raw)
	if err != nil {
		return nil
	}
	var out []string
	for _, w := range Words(u.Path) {
		if len(w) < 3 || stop[w] || urlNoise[w] || isDigits(w) || hasDigitRun(w) {
			continue
		}
		out = append(out, english.Stem(w, false))
	}
	return out
}

// Set returns the unique tokens.
func Set(tokens []string) map[string]bool {
	m := make(map[string]bool, len(tokens))
	for _, t := range tokens {
		m[t] = true
	}
	return m
}

func isDigits(w string) bool {
	for _, r := range w {
		if !unicode.IsDigit(r) {
			return false
		}
	}
	return true
}

// hasDigitRun drops ids like "a1b2c3d4" or "202310071234".
func hasDigitRun(w string) bool {
	n := 0
	for _, r := range w {
		if unicode.IsDigit(r) {
			n++
		}
	}
	return n >= 3
}

var trackingParams = []string{"utm_", "fbclid", "gclid", "mc_cid", "mc_eid", "ocid", "cmpid", "ref", "ref_src", "smid", "taid", "at_medium", "at_campaign"}

// CanonicalURL normalises a URL for deduplication.
func CanonicalURL(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" {
		return strings.TrimSpace(raw)
	}
	u.Scheme = strings.ToLower(u.Scheme)
	if u.Scheme == "http" {
		u.Scheme = "https"
	}
	u.Host = strings.ToLower(u.Host)
	u.Fragment = ""
	q := u.Query()
	for k := range q {
		lk := strings.ToLower(k)
		for _, p := range trackingParams {
			if strings.HasPrefix(lk, p) {
				q.Del(k)
			}
		}
	}
	keys := make([]string, 0, len(q))
	for k := range q {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var b strings.Builder
	for i, k := range keys {
		for j, v := range q[k] {
			if i+j > 0 {
				b.WriteByte('&')
			}
			b.WriteString(url.QueryEscape(k) + "=" + url.QueryEscape(v))
		}
	}
	u.RawQuery = b.String()
	if len(u.Path) > 1 {
		u.Path = strings.TrimRight(u.Path, "/")
	}
	return u.String()
}

// Domain returns the host of a URL, lower-cased and without "www.".
func Domain(rawURL string) string {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return ""
	}
	return strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
}

// WordCount counts whitespace-separated words.
func WordCount(s string) int { return len(strings.Fields(s)) }

// TruncateWords cuts s to at most n words, adding an ellipsis if cut.
func TruncateWords(s string, n int) string {
	f := strings.Fields(s)
	if len(f) <= n {
		return strings.Join(f, " ")
	}
	return strings.Join(f[:n], " ") + " …"
}

// Squash trims s and collapses every run of whitespace into one space.
func Squash(s string) string { return strings.Join(strings.Fields(s), " ") }

// strayEnd matches junk a model sometimes leaves after a sentence's final period: more periods, or one or two
// letters with no space ("uncertain.P", "states..").
var strayEnd = regexp.MustCompile(`\.(\.+|\pL{1,2})$`)

// Sentence squashes s and drops stray characters after its final period.
func Sentence(s string) string { return strayEnd.ReplaceAllString(Squash(s), ".") }

// CleanList squashes each string, optionally lower-cases it, and keeps the first n distinct non-empty ones.
// The result is never nil.
func CleanList(in []string, n int, lower bool) []string {
	out := []string{}
	for _, s := range in {
		s = Squash(s)
		if lower {
			s = strings.ToLower(s)
		}
		if s != "" && !slices.Contains(out, s) && len(out) < n {
			out = append(out, s)
		}
	}
	return out
}

// Overlap returns the number of shared keys between two token sets.
func Overlap(a, b map[string]bool) int {
	if len(a) > len(b) {
		a, b = b, a
	}
	n := 0
	for k := range a {
		if b[k] {
			n++
		}
	}
	return n
}
