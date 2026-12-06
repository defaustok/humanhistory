package wiki

import "testing"

// Synthetic fixture in the Current Events format (not copied page content).
const fixture = `{{Current events|year=2030|month=1|day=2|content=
<!-- All news items below this line -->
'''Armed conflicts and attacks'''
*[[Example war]]
**[[Siege of Exampletown]]
***Forces of [[Northland]] capture [[Exampletown]] after a two-week siege. [https://news.example.org/a-1 (Example News)] [https://wire.example.com/b-2 (Example Wire)]
*A [[ceasefire]] is announced in [[Southland]]. [https://example.net/c (Example Net)]

'''Science and technology'''
*[[Example Space Agency]] launches the ''Explorer'' probe to [[Jupiter|the giant planet]].{{cite|x}} [https://space.example.com/d (Space Example)]
<!-- All news items above this line -->|}}`

func TestParseCurrentEvents(t *testing.T) {
	items := ParseCurrentEvents(fixture)
	if len(items) != 3 {
		t.Fatalf("items = %d: %+v", len(items), items)
	}
	a := items[0]
	if a.Section != "Armed conflicts and attacks" || a.Topic != "Example war" {
		t.Fatalf("bad section/topic: %+v", a)
	}
	if a.Text != "Forces of Northland capture Exampletown after a two-week siege." {
		t.Fatalf("text = %q", a.Text)
	}
	if len(a.CitedURLs) != 2 || a.WikiTitles[0] != "Siege of Exampletown" {
		t.Fatalf("links: %+v", a)
	}
	if items[1].Topic != "" || items[1].Section != "Armed conflicts and attacks" {
		t.Fatalf("top-level item: %+v", items[1])
	}
	c := items[2]
	if c.Text != "Example Space Agency launches the Explorer probe to the giant planet." {
		t.Fatalf("text = %q", c.Text)
	}
	if c.WikiTitles[len(c.WikiTitles)-1] != "Jupiter" {
		t.Fatalf("titles %v", c.WikiTitles)
	}
}
