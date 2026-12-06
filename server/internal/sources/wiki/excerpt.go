package wiki

import (
	"sort"
	"strings"

	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// Excerpt picks the lead paragraphs plus the paragraphs most relevant to query, up to maxWords,
// preserving original order. This keeps per-day storage bounded while the revid allows full retrieval.
func Excerpt(paras []Paragraph, query string, leadParas, maxWords int) string {
	if len(paras) == 0 {
		return ""
	}
	q := textutil.Set(textutil.Tokens(query))
	type scored struct {
		i     int
		score float64
	}
	chosen := map[int]bool{}
	words := 0
	for i := 0; i < len(paras) && i < leadParas; i++ {
		chosen[i] = true
		words += textutil.WordCount(paras[i].Text)
	}
	var cands []scored
	for i := leadParas; i < len(paras); i++ {
		p := textutil.Set(textutil.Tokens(paras[i].Section + " " + paras[i].Text))
		ov := textutil.Overlap(q, p)
		if ov == 0 {
			continue
		}
		cands = append(cands, scored{i, float64(ov) / (1 + float64(len(p))/80)})
	}
	sort.Slice(cands, func(a, b int) bool { return cands[a].score > cands[b].score })
	for _, c := range cands {
		w := textutil.WordCount(paras[c.i].Text)
		if words+w > maxWords {
			continue
		}
		chosen[c.i] = true
		words += w
	}
	var b strings.Builder
	last := ""
	for i, p := range paras {
		if !chosen[i] {
			continue
		}
		if p.Section != last && p.Section != "" {
			b.WriteString("[" + p.Section + "] ")
			last = p.Section
		}
		b.WriteString(p.Text)
		b.WriteString("\n\n")
	}
	return strings.TrimSpace(b.String())
}
