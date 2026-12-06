// Package cluster turns a day's raw inputs into stories and scores them.
//
// Grouping is structural first: one story per (Current Events section, top-level topic).
// Pageview spikes and HN items attach by shared Wikipedia titles or token overlap; GDELT
// article URLs attach by IDF-weighted slug-token overlap, which yields coverage counts.
package cluster

import (
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/defaustok/humanhistory/server/internal/sources/gdelt"
	"github.com/defaustok/humanhistory/server/internal/sources/hn"
	"github.com/defaustok/humanhistory/server/internal/sources/wiki"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// Seed is a story under construction.
type Seed struct {
	Key            string
	Label          string
	Section        string
	Origin         string // current_events | pageviews
	EventPositions []int
	EventTexts     []string
	CitedURLs      []string
	WikiTitles     []string
	Tokens         map[string]bool
	Coverage       store.Coverage
	DocRefs        []string
	Prelim         float64
}

// Query returns text describing the seed (for excerpt selection and matching).
func (s *Seed) Query() string { return s.Label + ". " + strings.Join(s.EventTexts, " ") }

// FromEvents groups Current Events items into seeds.
func FromEvents(items []wiki.Item) []*Seed {
	var seeds []*Seed
	byKey := map[string]*Seed{}
	for _, it := range items {
		key := "ce|" + it.Section + "|" + it.Topic
		label := it.Topic
		if it.Topic == "" {
			key = fmt.Sprintf("ce|%s|#%d", it.Section, it.Position)
			label = textutil.TruncateWords(it.Text, 14)
		}
		s, ok := byKey[key]
		if !ok {
			s = &Seed{Key: key, Label: label, Section: it.Section, Origin: "current_events"}
			byKey[key] = s
			seeds = append(seeds, s)
		}
		s.EventPositions = append(s.EventPositions, it.Position)
		s.EventTexts = append(s.EventTexts, it.Text)
		s.CitedURLs = append(s.CitedURLs, it.CitedURLs...)
		s.WikiTitles = appendUnique(s.WikiTitles, it.WikiTitles...)
	}
	for _, s := range seeds {
		s.Tokens = textutil.Set(textutil.Tokens(s.Label + " " + strings.Join(s.EventTexts, " ") + " " + strings.Join(s.WikiTitles, " ")))
	}
	return seeds
}

// Spike is a Wikipedia article whose views jumped on the day.
type Spike struct {
	Title string  `json:"title"`
	Views int     `json:"views"`
	Ratio float64 `json:"ratio"`
}

var spikeSkipPrefixes = []string{"Special:", "Wikipedia:", "File:", "Portal:", "Help:", "Category:", "Template:", "User:", "Talk:", "Draft:", "Module:", "MediaWiki:"}

// Spikes finds articles whose views on the day far exceed their recent baseline.
func Spikes(today []wiki.PageView, prev [][]wiki.PageView, n int) []Spike {
	if len(today) == 0 {
		return nil
	}
	floor := today[len(today)-1].Views // the 1000th entry's views
	hist := map[string][]int{}
	for _, day := range prev {
		for _, pv := range day {
			hist[pv.Article] = append(hist[pv.Article], pv.Views)
		}
	}
	var out []Spike
	for _, pv := range today {
		a := pv.Article
		if a == "Main_Page" || a == "-" || strings.HasPrefix(a, "Undefined") || hasPrefix(a, spikeSkipPrefixes) || pv.Views < 20000 {
			continue
		}
		vals := hist[a]
		for len(vals) < len(prev) { // absent from a previous top list ⇒ below that day's floor
			vals = append(vals, floor/2)
		}
		base := median(vals)
		if base <= 0 {
			base = floor / 2
		}
		ratio := float64(pv.Views) / math.Max(1, float64(base))
		if ratio < 2.5 {
			continue
		}
		out = append(out, Spike{Title: wiki.NormalizeTitle(a), Views: pv.Views, Ratio: math.Round(ratio*10) / 10})
	}
	sort.Slice(out, func(i, j int) bool {
		return math.Log(out[i].Ratio)*math.Log(float64(out[i].Views)) > math.Log(out[j].Ratio)*math.Log(float64(out[j].Views))
	})
	if len(out) > n {
		out = out[:n]
	}
	return out
}

// AttachSpikes attaches spikes to seeds by shared title; unmatched spikes become new seeds.
func AttachSpikes(seeds []*Seed, spikes []Spike) []*Seed {
	for _, sp := range spikes {
		lt := strings.ToLower(sp.Title)
		var target *Seed
		for _, s := range seeds {
			for _, t := range s.WikiTitles {
				if strings.ToLower(t) == lt {
					target = s
					break
				}
			}
			if target != nil {
				break
			}
		}
		if target == nil {
			tt := textutil.Set(textutil.Tokens(sp.Title))
			for _, s := range seeds {
				if s.Origin == "current_events" && len(tt) >= 2 && textutil.Overlap(tt, s.Tokens) >= len(tt) {
					target = s
					break
				}
			}
		}
		if target == nil {
			target = &Seed{
				Key: "pv|" + sp.Title, Label: sp.Title, Section: "What people looked up", Origin: "pageviews",
				WikiTitles: []string{sp.Title}, Tokens: textutil.Set(textutil.Tokens(sp.Title)),
			}
			seeds = append(seeds, target)
		}
		if sp.Views > target.Coverage.Pageviews {
			target.Coverage.Pageviews = sp.Views
			target.Coverage.PageviewSpike = sp.Ratio
		}
	}
	return seeds
}

// AttachHN adds HN points to seeds that share a cited URL or several tokens.
func AttachHN(seeds []*Seed, stories []hn.Story) {
	for _, h := range stories {
		ht := textutil.Set(textutil.Tokens(h.Title))
		cu := textutil.CanonicalURL(h.URL)
		for _, s := range seeds {
			match := false
			for _, u := range s.CitedURLs {
				if h.URL != "" && textutil.CanonicalURL(u) == cu {
					match = true
				}
			}
			if match || textutil.Overlap(ht, s.Tokens) >= 3 {
				s.Coverage.HNPoints += h.Points
			}
		}
	}
}

// GDELTSummary is the day-level GDELT aggregate stored as a signal.
type GDELTSummary struct {
	URLs       int            `json:"urls"`
	Domains    int            `json:"domains"`
	Matched    int            `json:"matched"`
	TopDomains map[string]int `json:"top_domains"`
}

// AttachGDELT matches GDELT article URLs to seeds and fills coverage.
func AttachGDELT(seeds []*Seed, docs []gdelt.URLDoc, tier func(string) int, sample func(string) bool) GDELTSummary {
	sum := GDELTSummary{URLs: len(docs), TopDomains: map[string]int{}}
	if len(docs) == 0 || len(seeds) == 0 {
		return sum
	}
	df := map[string]int{}
	domains := map[string]int{}
	for _, d := range docs {
		for t := range textutil.Set(d.Tokens) {
			df[t]++
		}
		domains[d.Domain]++
	}
	sum.Domains = len(domains)
	n := float64(len(docs))
	idf := func(t string) float64 { return math.Log(n / float64(1+df[t])) }

	type agg struct {
		domains   map[string]bool
		countries map[string]bool
		tone      float64
		articles  int
		samples   []gdelt.URLDoc
	}
	aggs := make([]agg, len(seeds))
	for i := range aggs {
		aggs[i] = agg{domains: map[string]bool{}, countries: map[string]bool{}}
	}
	for _, d := range docs {
		toks := textutil.Set(d.Tokens)
		best, second, bi := 0.0, 0.0, -1
		bestN, bestRare := 0, false
		for i, s := range seeds {
			score, matched, rare := 0.0, 0, false
			for t := range toks {
				if s.Tokens[t] {
					w := idf(t)
					score += w
					matched++
					if w > 4.0 {
						rare = true
					}
				}
			}
			if score > best {
				second, best, bi, bestN, bestRare = best, score, i, matched, rare
			} else if score > second {
				second = score
			}
		}
		if bi < 0 || bestN < 2 || !bestRare || best < 7 || best < second*1.25 {
			continue
		}
		a := &aggs[bi]
		a.articles++
		a.domains[d.Domain] = true
		if d.Country != "" {
			a.countries[d.Country] = true
		}
		a.tone += d.Tone
		a.samples = append(a.samples, d)
		sum.Matched++
	}
	for i, s := range seeds {
		a := aggs[i]
		if a.articles == 0 {
			continue
		}
		c := &s.Coverage
		c.GDELTArticles = a.articles
		c.GDELTDomains = len(a.domains)
		c.Countries = len(a.countries)
		c.Tone = math.Round(a.tone/float64(a.articles)*10) / 10
		for dom := range a.domains {
			switch tier(dom) {
			case 3:
				c.WireDomains++
				c.WeightedDomains += 3
			case 2:
				c.MajorDomains++
				c.WeightedDomains += 2
			default:
				c.WeightedDomains++
			}
		}
		sort.SliceStable(a.samples, func(x, y int) bool {
			tx, ty := tier(a.samples[x].Domain), tier(a.samples[y].Domain)
			if tx != ty {
				return tx > ty
			}
			return a.samples[x].Events > a.samples[y].Events
		})
		seenDom := map[string]bool{}
		for _, sd := range a.samples {
			if len(c.SampleURLs) >= 6 {
				break
			}
			if seenDom[sd.Domain] || !sample(sd.Domain) {
				continue
			}
			seenDom[sd.Domain] = true
			c.SampleURLs = append(c.SampleURLs, sd.URL)
		}
	}
	type kv struct {
		k string
		v int
	}
	var kvs []kv
	for k, v := range domains {
		kvs = append(kvs, kv{k, v})
	}
	sort.Slice(kvs, func(i, j int) bool { return kvs[i].v > kvs[j].v })
	for i := 0; i < len(kvs) && i < 25; i++ {
		sum.TopDomains[kvs[i].k] = kvs[i].v
	}
	return sum
}

// PrelimScore ranks seeds before briefs exist (used to pick publisher pages to fetch).
func PrelimScore(s *Seed) float64 {
	return base(s.Origin, s.Coverage, len(s.EventPositions))
}

// FinalScore ranks a story using coverage and Haiku's significance.
func FinalScore(st store.Story) float64 {
	sig := 0
	if st.Brief != nil {
		sig = st.Brief.Significance
	}
	return base(st.Origin, st.Coverage, len(st.EventIDs)) + 0.45*float64(sig)
}

func base(origin string, c store.Coverage, events int) float64 {
	s := 0.0
	if origin == "current_events" {
		s += 2
	}
	s += 1.4 * math.Log1p(float64(c.GDELTArticles))
	s += 1.0 * math.Log1p(c.WeightedDomains)
	s += 0.7 * math.Log1p(float64(c.Countries))
	if c.PageviewSpike > 1 {
		s += 1.0 * math.Log1p(c.PageviewSpike)
	}
	s += 0.4 * math.Log1p(float64(c.Pageviews)/10000)
	s += 0.5 * math.Log1p(float64(c.HNPoints)/100)
	s += 0.3 * math.Min(float64(events), 5)
	return math.Round(s*100) / 100
}

func appendUnique(dst []string, vals ...string) []string {
	seen := map[string]bool{}
	for _, v := range dst {
		seen[v] = true
	}
	for _, v := range vals {
		if !seen[v] && v != "" {
			seen[v] = true
			dst = append(dst, v)
		}
	}
	return dst
}

func hasPrefix(s string, ps []string) bool {
	for _, p := range ps {
		if strings.HasPrefix(s, p) {
			return true
		}
	}
	return false
}

func median(v []int) int {
	if len(v) == 0 {
		return 0
	}
	c := append([]int(nil), v...)
	sort.Ints(c)
	return c[len(c)/2]
}
