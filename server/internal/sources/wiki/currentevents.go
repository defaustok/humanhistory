// Package wiki fetches Wikipedia Current Events pages, historical article revisions and pageviews.
package wiki

import (
	"regexp"
	"strings"
)

// Item is one leaf news item from a Current Events page.
type Item struct {
	Position   int
	Section    string
	Topic      string   // top-level topic (depth-1 bullet), if any
	TopicPath  []string // all ancestor bullet texts
	Text       string   // plain text of the item
	WikiTitles []string // linked article titles, nearest ancestor topics first, then item links
	CitedURLs  []string
}

var (
	reSection  = regexp.MustCompile(`^'''(.+?)'''\s*$`)
	reSection2 = regexp.MustCompile(`^;\s*(.+?)\s*$`)
	reBullet   = regexp.MustCompile(`^(\*+)\s*(.*)$`)
	reExtLink  = regexp.MustCompile(`\[(https?://[^\s\]]+)(?:\s+([^\]]*))?\]`)
	reIntLink  = regexp.MustCompile(`\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]`)
	reComment  = regexp.MustCompile(`(?s)<!--.*?-->`)
	reRef      = regexp.MustCompile(`(?s)<ref[^>/]*/>|<ref[^>]*>.*?</ref>`)
	reTag      = regexp.MustCompile(`</?[a-zA-Z][^>]*>`)
	reSpaces   = regexp.MustCompile(`\s+`)
)

// ParseCurrentEvents parses the wikitext of a "Portal:Current events/YYYY Month D" page.
func ParseCurrentEvents(wikitext string) []Item {
	wikitext = reComment.ReplaceAllString(wikitext, "")
	var (
		items   []Item
		section = "General"
		stack   []string   // ancestor plain texts by depth-1
		titles  [][]string // ancestor links by depth-1
	)
	for _, raw := range strings.Split(wikitext, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" {
			continue
		}
		if m := reSection.FindStringSubmatch(line); m != nil {
			section = strings.TrimSpace(m[1])
			stack, titles = nil, nil
			continue
		}
		if m := reSection2.FindStringSubmatch(line); m != nil && !strings.HasPrefix(line, ";;") {
			section = strings.TrimSpace(m[1])
			stack, titles = nil, nil
			continue
		}
		m := reBullet.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		depth := len(m[1])
		body := m[2]
		text, links, ext := Plain(body)
		if depth-1 < len(stack) {
			stack, titles = stack[:depth-1], titles[:depth-1]
		}
		for len(stack) < depth-1 { // malformed nesting: pad
			stack, titles = append(stack, ""), append(titles, nil)
		}
		if len(ext) == 0 {
			// A topic/heading bullet.
			stack, titles = append(stack, text), append(titles, links)
			continue
		}
		it := Item{Position: len(items), Section: section, Text: text, CitedURLs: ext}
		for i, s := range stack {
			if s != "" {
				it.TopicPath = append(it.TopicPath, s)
			}
			if i == 0 {
				it.Topic = s
			}
		}
		seen := map[string]bool{}
		add := func(ts []string) {
			for _, t := range ts {
				if !seen[t] {
					seen[t] = true
					it.WikiTitles = append(it.WikiTitles, t)
				}
			}
		}
		for i := len(titles) - 1; i >= 0; i-- { // nearest ancestor first
			add(titles[i])
		}
		add(links)
		items = append(items, it)
	}
	return items
}

// Plain converts a wikitext fragment to plain text, returning internal link titles and external URLs.
func Plain(s string) (text string, titles []string, urls []string) {
	s = reRef.ReplaceAllString(s, "")
	for _, m := range reExtLink.FindAllStringSubmatch(s, -1) {
		urls = append(urls, m[1])
	}
	s = reExtLink.ReplaceAllString(s, "")
	s = stripTemplates(s)
	s = reIntLink.ReplaceAllStringFunc(s, func(l string) string {
		m := reIntLink.FindStringSubmatch(l)
		target := strings.TrimSpace(m[1])
		label := target
		if m[2] != "" {
			label = m[2]
		}
		lower := strings.ToLower(target)
		if strings.HasPrefix(lower, "file:") || strings.HasPrefix(lower, "image:") || strings.HasPrefix(lower, "category:") {
			return ""
		}
		if i := strings.Index(target, "#"); i >= 0 {
			target = target[:i]
		}
		target = strings.TrimPrefix(target, ":")
		if target != "" {
			titles = append(titles, NormalizeTitle(target))
		}
		return label
	})
	s = strings.ReplaceAll(s, "'''", "")
	s = strings.ReplaceAll(s, "''", "")
	s = reTag.ReplaceAllString(s, "")
	s = strings.ReplaceAll(s, "&nbsp;", " ")
	s = reSpaces.ReplaceAllString(s, " ")
	return strings.TrimSpace(s), titles, urls
}

// stripTemplates removes {{...}} templates (nesting-aware).
func stripTemplates(s string) string {
	var b strings.Builder
	depth := 0
	for i := 0; i < len(s); i++ {
		if i+1 < len(s) && s[i] == '{' && s[i+1] == '{' {
			depth++
			i++
			continue
		}
		if i+1 < len(s) && s[i] == '}' && s[i+1] == '}' && depth > 0 {
			depth--
			i++
			continue
		}
		if depth == 0 {
			b.WriteByte(s[i])
		}
	}
	return b.String()
}

// NormalizeTitle canonicalises a page title (spaces, first letter upper).
func NormalizeTitle(t string) string {
	t = strings.TrimSpace(strings.ReplaceAll(t, "_", " "))
	t = reSpaces.ReplaceAllString(t, " ")
	if t == "" {
		return t
	}
	r := []rune(t)
	r[0] = []rune(strings.ToUpper(string(r[0])))[0]
	return string(r)
}
