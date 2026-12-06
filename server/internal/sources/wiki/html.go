package wiki

import (
	"io"
	"strings"

	"golang.org/x/net/html"
)

// Paragraph is a prose block with the heading it falls under.
type Paragraph struct {
	Section string
	Text    string
}

var skipClasses = []string{
	"infobox", "navbox", "reflist", "references", "thumb", "hatnote", "metadata", "mw-references",
	"refbegin", "sidebar", "ambox", "shortdescription", "toc", "mw-editsection", "noprint", "gallery",
	"mbox", "sistersitebox", "portalbox", "side-box", "vertical-navbox", "mw-empty-elt", "printfooter",
}

var stopSections = map[string]bool{
	"references": true, "see also": true, "external links": true, "notes": true, "further reading": true,
	"bibliography": true, "sources": true, "citations": true, "footnotes": true, "works cited": true,
}

// HTMLParagraphs extracts prose paragraphs (and list items) from rendered article HTML.
func HTMLParagraphs(r io.Reader) ([]Paragraph, error) {
	doc, err := html.Parse(r)
	if err != nil {
		return nil, err
	}
	var (
		out     []Paragraph
		section string
		stopped bool
	)
	var walk func(n *html.Node)
	walk = func(n *html.Node) {
		if stopped {
			return
		}
		if n.Type == html.ElementNode {
			switch n.Data {
			case "table", "style", "script", "figure", "sup", "math", "img", "noscript", "link", "meta":
				return
			}
			if hasSkipClass(n) {
				return
			}
			switch n.Data {
			case "h2", "h3":
				h := strings.TrimSpace(textOf(n))
				if stopSections[strings.ToLower(h)] {
					stopped = true
					return
				}
				section = h
				return
			case "p", "li":
				if t := clean(textOf(n)); len(strings.Fields(t)) >= 6 {
					out = append(out, Paragraph{Section: section, Text: t})
				}
				if n.Data == "p" {
					return
				}
				return
			}
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(doc)
	return out, nil
}

func hasSkipClass(n *html.Node) bool {
	for _, a := range n.Attr {
		if a.Key == "class" {
			for _, cls := range strings.Fields(a.Val) {
				for _, s := range skipClasses {
					if cls == s || strings.HasPrefix(cls, s+"-") {
						return true
					}
				}
			}
		}
		if a.Key == "role" && (a.Val == "navigation" || a.Val == "note") {
			return true
		}
	}
	return false
}

func textOf(n *html.Node) string {
	var b strings.Builder
	var f func(*html.Node)
	f = func(n *html.Node) {
		if n.Type == html.ElementNode {
			switch n.Data {
			case "sup", "style", "script", "table":
				return
			}
			if hasSkipClass(n) {
				return
			}
		}
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			f(c)
		}
	}
	f(n)
	return b.String()
}

func clean(s string) string {
	s = strings.ReplaceAll(s, " ", " ")
	return strings.Join(strings.Fields(s), " ")
}
