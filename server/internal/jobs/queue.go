package jobs

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/riverqueue/river/rivertype"

	"github.com/defaustok/humanhistory/server/internal/briefing"
	"github.com/defaustok/humanhistory/server/internal/explain"
	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/localize"
	"github.com/defaustok/humanhistory/server/internal/profile"
)

// Refresh outcomes (the `status` of POST /v1/feed/refresh; StatusLimit maps to 429).
const (
	StatusQueued  = "queued"
	StatusFresh   = "fresh"
	StatusRunning = "running"
	StatusLimit   = "limit"
)

// OpenGap is how old the last refresh must be before opening the feed triggers another one.
const OpenGap = 15 * time.Minute

// Inserter is the part of a River client that enqueues jobs.
type Inserter interface {
	Insert(ctx context.Context, args river.JobArgs, opts *river.InsertOpts) (*rivertype.JobInsertResult, error)
}

// NewInsertOnly builds a River client that can only insert jobs (the API process has no workers).
func NewInsertOnly(pool *pgxpool.Pool, log *slog.Logger) (*river.Client[pgx.Tx], error) {
	return river.NewClient(riverpgxv5.New(pool), &river.Config{Logger: log})
}

// Queue enqueues user-facing jobs. The API and the schedulers share its refresh rules.
type Queue struct {
	Client   Inserter
	Pool     *pgxpool.Pool
	Profiles *profile.Repo
	Budget   *feed.Budget
	Now      func() time.Time
}

func (q *Queue) now() time.Time {
	if q.Now != nil {
		return q.Now().UTC()
	}
	return time.Now().UTC()
}

// Refreshing reports whether a curate_user job is queued or running for the user.
func (q *Queue) Refreshing(ctx context.Context, userID string) (bool, error) {
	var ok bool
	err := q.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM river_job WHERE kind = 'curate_user'
		AND state IN ('available', 'pending', 'running', 'scheduled', 'retryable') AND args->>'user_id' = $1)`, userID).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("refreshing: %w", err)
	}
	return ok, nil
}

// Refresh enqueues a curate_user job when the user's feed can gain something: no refresh is running,
// the last refresh is at least minGap old, new candidates exist and the user has AI budget left.
func (q *Queue) Refresh(ctx context.Context, userID string, minGap time.Duration, reason string) (string, error) {
	running, err := q.Refreshing(ctx, userID)
	if err != nil {
		return "", err
	}
	if running {
		return StatusRunning, nil
	}
	p, err := q.Profiles.Get(ctx, userID)
	if err != nil {
		return "", err
	}
	if !p.Onboarded() {
		return "", feed.ErrNotOnboarded
	}
	now := q.now()
	if p.RefreshedAt != nil && now.Sub(*p.RefreshedAt) < minGap {
		return StatusFresh, nil
	}
	fresh, err := feed.HasNewCandidates(ctx, q.Pool, userID, p.RefreshedAt, now)
	if err != nil {
		return "", err
	}
	if !fresh {
		return StatusFresh, nil
	}
	ok, err := q.Budget.UserAllowed(ctx, userID, now)
	if err != nil {
		return "", err
	}
	if !ok {
		return StatusLimit, nil
	}
	res, err := q.Client.Insert(ctx, CurateUserArgs{UserID: userID, Reason: reason}, nil)
	if err != nil {
		return "", fmt.Errorf("enqueue curate: %w", err)
	}
	if res.UniqueSkippedAsDuplicate {
		return StatusRunning, nil
	}
	return StatusQueued, nil
}

// DistillMemo enqueues a memo distillation.
func (q *Queue) DistillMemo(ctx context.Context, userID string) error {
	if _, err := q.Client.Insert(ctx, DistillMemoArgs{UserID: userID}, nil); err != nil {
		return fmt.Errorf("enqueue memo: %w", err)
	}
	return nil
}

// MaybeDistill enqueues a memo distillation once MemoEventThreshold explicit events have piled up since the last memo.
func (q *Queue) MaybeDistill(ctx context.Context, userID string) error {
	p, err := q.Profiles.Get(ctx, userID)
	if err != nil || p == nil {
		return err
	}
	n, err := feed.ExplicitEventsSince(ctx, q.Pool, userID, p.MemoUpdatedAt)
	if err != nil {
		return err
	}
	if n < feed.MemoEventThreshold {
		return nil
	}
	return q.DistillMemo(ctx, userID)
}

// Explain asks for a story's next explainer: it marks the request (readers see "preparing") and enqueues the job.
func (q *Queue) Explain(ctx context.Context, storyID int64, priority int) error {
	if err := explain.Request(ctx, q.Pool, storyID); err != nil {
		return fmt.Errorf("explain request: %w", err)
	}
	return q.insert(ctx, ExplainStoryArgs{StoryID: storyID}, priority)
}

// Brief asks for a scope's next briefing (see Explain).
func (q *Queue) Brief(ctx context.Context, scope string, priority int) error {
	if err := briefing.Requested(ctx, q.Pool, scope); err != nil {
		return fmt.Errorf("briefing request: %w", err)
	}
	return q.insert(ctx, BriefScopeArgs{Scope: scope}, priority)
}

// Localize asks for the view of k in each target.
func (q *Queue) Localize(ctx context.Context, k localize.Key, targets []localize.Target, priority int) error {
	for _, t := range targets {
		if err := q.insert(ctx, LocalizeViewArgs{View: k.Kind, ID: k.ID, Version: k.Version, Lang: t.Lang, Style: t.Style}, priority); err != nil {
			return err
		}
	}
	return nil
}

// insert enqueues a unique job. When the job is already waiting at a lower priority, it is moved up, so a reader
// doesn't wait behind background work.
func (q *Queue) insert(ctx context.Context, args river.JobArgs, priority int) error {
	res, err := q.Client.Insert(ctx, args, &river.InsertOpts{Priority: priority})
	if err != nil {
		return fmt.Errorf("enqueue %s: %w", args.Kind(), err)
	}
	if res.UniqueSkippedAsDuplicate && res.Job.Priority > priority {
		if _, err := q.Pool.Exec(ctx, `UPDATE river_job SET priority = $2 WHERE id = $1 AND state = 'available'`,
			res.Job.ID, priority); err != nil {
			return fmt.Errorf("raise %s priority: %w", args.Kind(), err)
		}
	}
	return nil
}

// ResolveInterest enqueues the background resolution of a custom interest.
func (q *Queue) ResolveInterest(ctx context.Context, interestID int64) error {
	if _, err := q.Client.Insert(ctx, ResolveInterestArgs{InterestID: interestID}, nil); err != nil {
		return fmt.Errorf("enqueue interest: %w", err)
	}
	return nil
}
