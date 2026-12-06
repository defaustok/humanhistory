package cluster

import (
	"testing"

	"github.com/defaustok/humanhistory/server/internal/sources/gdelt"
	"github.com/defaustok/humanhistory/server/internal/sources/wiki"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

func items() []wiki.Item {
	return []wiki.Item{
		{Position: 0, Section: "Armed conflicts and attacks", Topic: "Example war", Text: "Northland forces capture Exampletown after a siege.", WikiTitles: []string{"Siege of Exampletown", "Example war"}},
		{Position: 1, Section: "Armed conflicts and attacks", Topic: "Example war", Text: "Exampletown mayor flees to Southland.", WikiTitles: []string{"Example war"}},
		{Position: 2, Section: "Science and technology", Text: "The Explorer probe launches toward Jupiter.", WikiTitles: []string{"Explorer (probe)", "Jupiter"}},
	}
}

func TestFromEventsGroupsByTopic(t *testing.T) {
	seeds := FromEvents(items())
	if len(seeds) != 2 || len(seeds[0].EventPositions) != 2 || seeds[0].Label != "Example war" {
		t.Fatalf("seeds: %+v", seeds)
	}
}

func TestSpikesAndAttach(t *testing.T) {
	today := []wiki.PageView{{Article: "Main_Page", Views: 5e6}, {Article: "Siege_of_Exampletown", Views: 300000}, {Article: "Famous_Singer", Views: 900000}, {Article: "Perennial", Views: 100000}, {Article: "Filler", Views: 25000}}
	prev := [][]wiki.PageView{{{Article: "Perennial", Views: 95000}, {Article: "Famous_Singer", Views: 30000}, {Article: "Filler", Views: 25000}}}
	sp := Spikes(today, prev, 10)
	if len(sp) != 2 {
		t.Fatalf("spikes: %+v", sp)
	}
	seeds := AttachSpikes(FromEvents(items()), sp)
	if len(seeds) != 3 || seeds[0].Coverage.Pageviews != 300000 || seeds[2].Origin != "pageviews" {
		t.Fatalf("attach: %+v", seeds)
	}
}

func TestAttachGDELT(t *testing.T) {
	seeds := FromEvents(items())
	var docs []gdelt.URLDoc
	add := func(u, dom, c string) {
		docs = append(docs, gdelt.URLDoc{URL: u, Domain: dom, Country: c, Tokens: textutil.SlugTokens(u), Events: 1})
	}
	add("https://a.example.com/2030/01/02/northland-captures-exampletown-siege", "a.example.com", "XX")
	add("https://wire.example/2030/01/02/exampletown-siege-northland-forces", "apnews.com", "YY")
	for i := 0; i < 200; i++ { // background noise so common tokens get low IDF
		add("https://noise.example/"+string(rune('a'+i%26))+"/football-match-report-weather-forecast", "noise.example", "")
	}
	sum := AttachGDELT(seeds, docs, func(d string) int {
		if d == "apnews.com" {
			return 3
		}
		return 1
	}, func(string) bool { return true })
	c := seeds[0].Coverage
	if c.GDELTArticles != 2 || c.WireDomains != 1 || c.Countries != 2 || sum.Matched != 2 {
		t.Fatalf("coverage %+v sum %+v", c, sum)
	}
	if seeds[1].Coverage.GDELTArticles != 0 {
		t.Fatal("probe should not match")
	}
}
