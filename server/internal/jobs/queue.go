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

	"github.com/defaustok/humanhistory/server/internal/feed"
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

// ResolveInterest enqueues the background resolution of a custom interest.
func (q *Queue) ResolveInterest(ctx context.Context, interestID int64) error {
	if _, err := q.Client.Insert(ctx, ResolveInterestArgs{InterestID: interestID}, nil); err != nil {
		return fmt.Errorf("enqueue interest: %w", err)
	}
	return nil
}
