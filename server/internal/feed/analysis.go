// Package feed is the personal layer: the topic/style catalog, candidate scoring, AI curation into feed cards,
// learned affinities, the memo, and the feed's read and feedback queries.
package feed

// Analysis is the shared English analysis of a story (stories.analysis).
type Analysis struct {
	Title    string   `json:"title"`
	Summary  string   `json:"summary"`
	Facts    []string `json:"facts"`
	NewFacts []string `json:"new_facts,omitempty"` // facts new since the previous analysis (re-analysis only)
	Why      string   `json:"why"`                 // 1–2 sentences: the mechanism
	Next     []Next   `json:"next,omitempty"`      // 0–2 likely consequences
	Kind     string   `json:"kind"`                // news | update | analysis | feature
}
