package feed

import (
	"context"
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Affinity tuning.
const (
	// AffinityHalfLife is how fast learned weights fade (applied lazily on read and write).
	AffinityHalfLife = 30 * 24 * time.Hour
	// MaxAffinity bounds a single weight.
	MaxAffinity = 5.0
	// DwellThresholdMs is the dwell time that counts as real reading.
	DwellThresholdMs = 20000
)

// Signal weights (see docs/PLAN.md, feedback loop).
const (
	deltaLike    = 1.0
	deltaDislike = -1.5
	deltaOpen    = 0.3
	deltaDwell   = 0.5
	deltaSave    = 0.8
	deltaHide    = -1.0
)

// Dim is one affinity dimension, e.g. {topic, ai}, {entity, openai}, {source, kyivindependent.com}, {country, UA}.
type Dim struct {
	Kind string
	Key  string
}

// Affinities are a user's effective (decayed) weights.
type Affinities map[Dim]float64

// StoryDims are the dimensions feedback on a story touches.
type StoryDims struct {
	Topics    []string
	Entities  []string
	Countries []string
	Source    string // the story's lead source domain
}

// Decay fades a weight by its age with AffinityHalfLife.
func Decay(w float64, age time.Duration) float64 {
	if age <= 0 {
		return w
	}
	return w * math.Pow(0.5, age.Hours()/AffinityHalfLife.Hours())
}

// ClampAffinity bounds a weight to ±MaxAffinity.
func ClampAffinity(w float64) float64 { return math.Max(-MaxAffinity, math.Min(MaxAffinity, w)) }

// Deltas returns the weight changes for a feedback signal on a story.
// signal: like | dislike | open | dwell | save | hide. reason applies to dislike: topic | source | story | country | other.
func Deltas(signal, reason string, d StoryDims) map[Dim]float64 {
	out := map[Dim]float64{}
	add := func(kind string, keys []string, v float64) {
		for _, k := range keys {
			if k != "" {
				out[Dim{kind, k}] += v
			}
		}
	}
	all := func(v float64) {
		add("topic", d.Topics, v)
		add("entity", d.Entities, v)
		add("country", d.Countries, v)
		add("source", []string{d.Source}, v)
	}
	switch signal {
	case "like":
		all(deltaLike)
	case "open":
		all(deltaOpen)
	case "dwell":
		all(deltaDwell)
	case "save":
		all(deltaSave)
	case "hide":
		all(deltaHide)
	case "dislike":
		switch reason {
		case "topic":
			add("topic", d.Topics, deltaDislike)
		case "source":
			add("source", []string{d.Source}, deltaDislike)
		case "country":
			add("country", d.Countries, deltaDislike)
		case "story":
			// "Not this story": the story's own subjects, not its broad topic.
			add("entity", d.Entities, deltaDislike)
		default:
			all(deltaDislike)
		}
	}
	return out
}

// Negate returns the deltas with the opposite sign (used to undo a reaction or a save).
func Negate(m map[Dim]float64) map[Dim]float64 {
	out := make(map[Dim]float64, len(m))
	for k, v := range m {
		out[k] = -v
	}
	return out
}

// Merge adds b into a.
func Merge(a, b map[Dim]float64) map[Dim]float64 {
	if a == nil {
		a = map[Dim]float64{}
	}
	for k, v := range b {
		a[k] += v
	}
	return a
}

// Querier is satisfied by a pool, a connection or a transaction.
type Querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// ApplyDeltas decays each stored weight to now, adds the delta and clamps it.
func ApplyDeltas(ctx context.Context, q Querier, userID string, deltas map[Dim]float64) error {
	for d, v := range deltas {
		if v == 0 {
			continue
		}
		_, err := q.Exec(ctx, `
			INSERT INTO affinities AS a (user_id, kind, key, weight, updated_at)
			VALUES ($1, $2, $3, greatest(-$5::float8, least($5::float8, $4::float8)), now())
			ON CONFLICT (user_id, kind, key) DO UPDATE SET
			  weight = greatest(-$5::float8, least($5::float8,
			    a.weight * power(0.5, extract(epoch FROM (now() - a.updated_at)) / $6::float8) + $4::float8)),
			  updated_at = now()`,
			userID, d.Kind, d.Key, v, MaxAffinity, AffinityHalfLife.Seconds())
		if err != nil {
			return fmt.Errorf("apply affinity %s/%s: %w", d.Kind, d.Key, err)
		}
	}
	return nil
}

// LoadAffinities returns a user's weights decayed to now; near-zero weights are dropped.
func LoadAffinities(ctx context.Context, q Querier, userID string, now time.Time) (Affinities, error) {
	rows, err := q.Query(ctx, `SELECT kind, key, weight, updated_at FROM affinities WHERE user_id = $1`, userID)
	if err != nil {
		return nil, fmt.Errorf("load affinities: %w", err)
	}
	defer rows.Close()
	out := Affinities{}
	for rows.Next() {
		var d Dim
		var w float64
		var at time.Time
		if err := rows.Scan(&d.Kind, &d.Key, &w, &at); err != nil {
			return nil, err
		}
		if w = Decay(w, now.Sub(at)); math.Abs(w) >= 0.01 {
			out[d] = w
		}
	}
	return out, rows.Err()
}

// Weighted is one dimension with its weight.
type Weighted struct {
	Dim
	Weight float64
}

// Top returns the n strongest positive and n strongest negative weights.
func (a Affinities) Top(n int) (pos, neg []Weighted) {
	for d, w := range a {
		if w > 0 {
			pos = append(pos, Weighted{d, w})
		} else if w < 0 {
			neg = append(neg, Weighted{d, w})
		}
	}
	sort.Slice(pos, func(i, j int) bool {
		return pos[i].Weight > pos[j].Weight || (pos[i].Weight == pos[j].Weight && pos[i].Key < pos[j].Key)
	})
	sort.Slice(neg, func(i, j int) bool {
		return neg[i].Weight < neg[j].Weight || (neg[i].Weight == neg[j].Weight && neg[i].Key < neg[j].Key)
	})
	if len(pos) > n {
		pos = pos[:n]
	}
	if len(neg) > n {
		neg = neg[:n]
	}
	return pos, neg
}
