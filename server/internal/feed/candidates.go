package feed

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/textutil"
)

// Candidate scoring weights.
const (
	CandidateWindow    = 48 * time.Hour
	MaxCandidates      = 40
	FreshnessHalfLife  = 8 * time.Hour
	WeightInterest     = 3.0
	WeightSignificance = 1.5
	WeightFreshness    = 1.0
	HomeCountryBonus   = 0.6
	LanguageBonus      = 0.2
	WeightAffinity     = 0.5
	AffinityClip       = 3.0
	DislikePenalty     = 0.75 // per story topic the user clearly dislikes
	dislikedTopicBelow = -1.0
	prefilterLimit     = 600
)

// Story is an analyzed story as candidate selection sees it.
type Story struct {
	ID                   int64
	Analysis             Analysis
	Topics               []string
	Entities             []string
	Countries            []string
	Langs                []string
	Sources              []string // source domains, best-ranked first
	Significance         int
	LastSeen             time.Time
	AnalyzedAt           time.Time
	AnalyzedArticleCount int
	PrevVersion          int        // highest version already in the user's feed; 0 = never shown
	Explainer            *Explainer // the latest explainer, nil when the story has none
	ExplainerVersion     int
	BasisExplainer       int // the explainer version the user's latest card was written from
}

// IsUpdate reports whether the story would be an update card.
func (s Story) IsUpdate() bool { return s.PrevVersion > 0 }

// ExplainerChanged reports whether the update comes from a newer explainer (it then has a what_changed).
func (s Story) ExplainerChanged() bool {
	return s.IsUpdate() && s.Explainer != nil && s.ExplainerVersion > s.BasisExplainer && s.Explainer.WhatChanged != ""
}

// Reader is what scoring knows about a user.
type Reader struct {
	Profile    profile.Profile
	Interests  []profile.Interest
	Affinities Affinities
}

// ScoreParts explains a score (logged and tested).
type ScoreParts struct {
	Interest, Significance, Freshness, Home, Language, Affinity, Penalty float64
}

// Candidate is a scored story.
type Candidate struct {
	Story
	Score      float64
	InterestID int64 // best-matching interest, 0 = none
	Parts      ScoreParts
}

// storyTokens is the stemmed vocabulary a custom interest is matched against.
func storyTokens(s Story) map[string]bool {
	text := s.Analysis.Title + " " + s.Analysis.Summary + " " + strings.Join(s.Entities, " ")
	return textutil.Set(textutil.Tokens(text))
}

// termMatches reports whether every token of a term appears in the story (or the term is one of its entities).
func termMatches(term string, tokens map[string]bool, entities []string) bool {
	term = strings.ToLower(strings.TrimSpace(term))
	if term == "" {
		return false
	}
	if slices.Contains(entities, term) {
		return true
	}
	tt := textutil.Tokens(term)
	if len(tt) == 0 {
		return false
	}
	for _, t := range tt {
		if !tokens[t] {
			return false
		}
	}
	return true
}

// MatchInterests returns the best-matching interest (custom interests win over topics, then position order)
// and the interest score: 1 for one match, +0.25 per extra match, at most 1.5.
func MatchInterests(s Story, interests []profile.Interest) (int64, float64) {
	var tokens map[string]bool
	var best int64
	bestCustom := false
	n := 0
	for _, in := range interests {
		matched := false
		switch in.Kind {
		case "topic":
			matched = slices.Contains(s.Topics, in.TopicKey)
		case "custom":
			if tokens == nil {
				tokens = storyTokens(s)
			}
			for _, term := range append([]string{in.Label}, in.Keywords...) {
				if termMatches(term, tokens, s.Entities) {
					matched = true
					break
				}
			}
		}
		if !matched {
			continue
		}
		n++
		if best == 0 || (in.Kind == "custom" && !bestCustom) {
			best, bestCustom = in.ID, in.Kind == "custom"
		}
	}
	if n == 0 {
		return 0, 0
	}
	return best, math.Min(1.5, 1+0.25*float64(n-1))
}

// Freshness is 1 for a story seen just now, halving every FreshnessHalfLife.
func Freshness(lastSeen, now time.Time) float64 {
	age := now.Sub(lastSeen)
	if age < 0 {
		age = 0
	}
	return math.Pow(0.5, age.Hours()/FreshnessHalfLife.Hours())
}

// AffinityScore sums the learned weights over a story's dimensions, clipped to ±AffinityClip,
// and returns the number of story topics the user clearly dislikes.
func AffinityScore(s Story, a Affinities) (float64, int) {
	sum := 0.0
	disliked := 0
	for _, t := range s.Topics {
		w := a[Dim{"topic", t}]
		sum += w
		if w <= dislikedTopicBelow {
			disliked++
		}
	}
	for _, e := range s.Entities {
		sum += a[Dim{"entity", e}]
	}
	for _, c := range s.Countries {
		sum += a[Dim{"country", c}]
	}
	for i, src := range s.Sources {
		if i >= 4 {
			break
		}
		sum += a[Dim{"source", src}]
	}
	return math.Max(-AffinityClip, math.Min(AffinityClip, sum)), disliked
}

// Score rates one story for a reader.
func Score(s Story, r Reader, now time.Time) Candidate {
	interestID, match := MatchInterests(s, r.Interests)
	aff, disliked := AffinityScore(s, r.Affinities)
	p := ScoreParts{
		Interest:     WeightInterest * match,
		Significance: WeightSignificance * float64(s.Significance) / 100,
		Freshness:    WeightFreshness * Freshness(s.LastSeen, now),
		Affinity:     WeightAffinity * aff,
		Penalty:      DislikePenalty * float64(disliked),
	}
	if r.Profile.Country != "" && slices.Contains(s.Countries, r.Profile.Country) {
		p.Home = HomeCountryBonus
	}
	if l, _ := LanguageByCode(r.Profile.Language); l.ER != "" && l.ER != "eng" && slices.Contains(s.Langs, l.ER) {
		p.Language = LanguageBonus
	}
	total := p.Interest + p.Significance + p.Freshness + p.Home + p.Language + p.Affinity - p.Penalty
	return Candidate{Story: s, Score: total, InterestID: interestID, Parts: p}
}

// Rank scores stories and returns the best limit, highest score first. Stories scoring ≤ 0 are dropped.
func Rank(stories []Story, r Reader, now time.Time, limit int) []Candidate {
	out := make([]Candidate, 0, len(stories))
	for _, s := range stories {
		if c := Score(s, r, now); c.Score > 0 {
			out = append(out, c)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Score != out[j].Score {
			return out[i].Score > out[j].Score
		}
		return out[i].ID > out[j].ID
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

// updateRule is the SQL condition for a story already in the feed (latest card l, latest explainer e) to come back
// as an update card: a newer explainer that says what changed; or, for stories never explained, a re-analysis after
// the story at least doubled with new facts. Hidden and disliked stories never come back.
const updateRule = `NOT l.hidden AND l.reaction IS DISTINCT FROM 'dislike' AND (
	  (e.version > l.basis_explainer_version AND coalesce(e.content->>'what_changed', '') <> '')
	  OR (e.version IS NULL AND s.analyzed_at > coalesce(l.basis_analyzed_at, 'epoch'::timestamptz)
	      AND s.analyzed_article_count >= 2 * greatest(l.basis_article_count, 1)
	      AND jsonb_array_length(coalesce(s.analysis->'new_facts', '[]'::jsonb)) > 0))`

// latestCard and latestExplainer are the joins updateRule reads.
const (
	latestCard = `LEFT JOIN LATERAL (SELECT version, basis_article_count, basis_analyzed_at, basis_explainer_version, hidden, reaction
	  FROM feed_items f WHERE f.user_id = $1 AND f.story_id = s.id ORDER BY version DESC LIMIT 1) l ON true`
	latestExplainer = `LEFT JOIN LATERAL (SELECT version, content, created_at FROM story_explainers x WHERE x.story_id = s.id
	  ORDER BY version DESC LIMIT 1) e ON true`
)

// LoadStories returns analyzed stories from the candidate window that the user hasn't seen, plus stories already in
// the feed that qualify for an update card (updateRule).
func LoadStories(ctx context.Context, q Querier, userID string, interests []profile.Interest, now time.Time) ([]Story, error) {
	var topicKeys, terms []string
	for _, in := range interests {
		if in.Kind == "topic" {
			topicKeys = append(topicKeys, in.TopicKey)
			continue
		}
		terms = append(terms, strings.ToLower(in.Label))
		for _, k := range in.Keywords {
			terms = append(terms, strings.ToLower(k))
		}
	}
	rows, err := q.Query(ctx, `
		SELECT s.id, s.analysis, s.topics, s.entities, s.countries, s.langs, s.significance, s.last_seen, s.analyzed_at,
		  s.analyzed_article_count, coalesce(l.version, 0), coalesce(l.basis_explainer_version, 0),
		  coalesce(e.version, 0), e.content,
		  ARRAY(SELECT a.source_uri FROM articles a WHERE a.story_id = s.id
		        GROUP BY a.source_uri ORDER BY min(coalesce(a.source_rank, 100000000)) LIMIT 4)
		FROM stories s `+latestCard+` `+latestExplainer+`
		WHERE s.analysis IS NOT NULL AND s.analyzed_at IS NOT NULL AND s.last_seen > $2
		  AND (l.version IS NULL OR (`+updateRule+`))
		ORDER BY (s.topics && $3::text[] OR s.entities && $4::text[]) DESC, s.significance DESC, s.last_seen DESC
		LIMIT $5`, userID, now.Add(-CandidateWindow), topicKeys, terms, prefilterLimit)
	if err != nil {
		return nil, fmt.Errorf("load candidate stories: %w", err)
	}
	defer rows.Close()
	var out []Story
	for rows.Next() {
		var s Story
		var raw, expl []byte
		if err := rows.Scan(&s.ID, &raw, &s.Topics, &s.Entities, &s.Countries, &s.Langs, &s.Significance, &s.LastSeen,
			&s.AnalyzedAt, &s.AnalyzedArticleCount, &s.PrevVersion, &s.BasisExplainer, &s.ExplainerVersion, &expl, &s.Sources); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(raw, &s.Analysis); err != nil || s.Analysis.Title == "" {
			continue
		}
		if expl != nil {
			var e Explainer
			if json.Unmarshal(expl, &e) == nil {
				s.Explainer = &e
			}
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// HasNewCandidates reports whether stories were analyzed or explained since t (nil = ever) that the user hasn't got yet.
func HasNewCandidates(ctx context.Context, q Querier, userID string, since *time.Time, now time.Time) (bool, error) {
	var ok bool
	err := q.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM stories s `+latestCard+` `+latestExplainer+`
		  WHERE s.analysis IS NOT NULL AND s.last_seen > $2
		    AND ($3::timestamptz IS NULL OR s.analyzed_at > $3 OR e.created_at > $3)
		    AND (l.version IS NULL OR (`+updateRule+`)))`,
		userID, now.Add(-CandidateWindow), since).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("new candidates: %w", err)
	}
	return ok, nil
}
