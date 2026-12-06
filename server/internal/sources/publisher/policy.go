// Package publisher fetches publisher pages under the owner's "standard" policy (decision O-8):
// skip deny-listed publishers and URLs disallowed by robots.txt for our agent or "*".
package publisher

import "strings"

// denied: publishers whose terms forbid automated/AI analysis without a licence (checked 2026-12-06).
var denied = []string{
	"reuters.com", "apnews.com", "nytimes.com", "bbc.co.uk", "bbc.com", "theguardian.com", "guardian.co.uk",
}

// paywalled: hard paywalls — never worth fetching.
var paywalled = []string{
	"wsj.com", "ft.com", "bloomberg.com", "economist.com", "thetimes.co.uk", "barrons.com", "nikkei.com",
	"theathletic.com", "washingtonpost.com",
}

// Tier weights used for coverage scoring (wire services ≫ established outlets ≫ the rest).
var wire = []string{
	"reuters.com", "apnews.com", "afp.com", "upi.com", "efe.com", "ansa.it", "kyodonews.net", "news.cn",
	"xinhuanet.com", "tass.com", "aa.com.tr", "ptinews.com", "dpa-international.com",
}

var major = []string{
	"nytimes.com", "washingtonpost.com", "wsj.com", "theguardian.com", "bbc.co.uk", "bbc.com", "cnn.com",
	"npr.org", "ft.com", "economist.com", "bloomberg.com", "latimes.com", "usatoday.com", "nbcnews.com",
	"cbsnews.com", "abcnews.go.com", "foxnews.com", "politico.com", "politico.eu", "axios.com", "thehill.com",
	"time.com", "theatlantic.com", "newyorker.com", "independent.co.uk", "telegraph.co.uk", "thetimes.co.uk",
	"news.sky.com", "dw.com", "france24.com", "lemonde.fr", "spiegel.de", "elpais.com", "aljazeera.com",
	"cbc.ca", "abc.net.au", "smh.com.au", "scmp.com", "japantimes.co.jp", "timesofindia.indiatimes.com",
	"hindustantimes.com", "thehindu.com", "euronews.com", "nature.com", "science.org", "newscientist.com",
	"wired.com", "arstechnica.com", "theverge.com", "techcrunch.com", "espn.com", "variety.com",
	"hollywoodreporter.com", "billboard.com", "apnews.com", "reuters.com", "voanews.com", "rferl.org",
	"theglobeandmail.com", "irishtimes.com", "nzherald.co.nz", "straitstimes.com", "koreaherald.com",
}

func matches(domain string, list []string) bool {
	domain = strings.TrimPrefix(strings.ToLower(domain), "www.")
	for _, d := range list {
		if domain == d || strings.HasSuffix(domain, "."+d) {
			return true
		}
	}
	return false
}

// Denied reports whether a domain is on the terms deny-list.
func Denied(domain string) bool { return matches(domain, denied) }

// Paywalled reports whether a domain is a hard paywall.
func Paywalled(domain string) bool { return matches(domain, paywalled) }

// Tier returns 3 for wire services, 2 for established outlets, 1 otherwise.
func Tier(domain string) int {
	switch {
	case matches(domain, wire):
		return 3
	case matches(domain, major):
		return 2
	default:
		return 1
	}
}
