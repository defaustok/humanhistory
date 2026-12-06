package publisher

import "testing"

func TestPolicy(t *testing.T) {
	if !Denied("www.reuters.com") || !Denied("edition.bbc.co.uk") || Denied("aljazeera.com") {
		t.Fatal("deny list")
	}
	if !Paywalled("wsj.com") || Paywalled("npr.org") {
		t.Fatal("paywall list")
	}
	if Tier("apnews.com") != 3 || Tier("www.npr.org") != 2 || Tier("blog.example.com") != 1 {
		t.Fatal("tiers")
	}
}
