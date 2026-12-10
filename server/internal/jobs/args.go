// Package jobs wires the background work into River: job kinds, workers, schedules and the
// enqueue helpers the API shares with the schedulers.
package jobs

import (
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
)

// Queue names.
const (
	QueueIngest  = "ingest"
	QueueAnalyze = "analyze"
)

// activeStates makes a job unique while it is queued or running (completed jobs don't block a new one).
var activeStates = []rivertype.JobState{
	rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRunning,
	rivertype.JobStateScheduled, rivertype.JobStateRetryable,
}

// whileActive is unique-by-args while queued or running.
var whileActive = river.UniqueOpts{ByArgs: true, ByState: activeStates}

// oncePer is unique within a period bucket, so worker restarts with RunOnStart don't repeat a run.
func oncePer(d time.Duration) river.UniqueOpts { return river.UniqueOpts{ByPeriod: d} }

// IngestTickArgs pulls the minute stream once.
type IngestTickArgs struct{}

// Kind implements river.JobArgs.
func (IngestTickArgs) Kind() string { return "ingest_tick" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (IngestTickArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: QueueIngest, MaxAttempts: 1}
}

// IngestTargetedArgs runs the targeted pulls for custom interests and countries.
type IngestTargetedArgs struct{}

// Kind implements river.JobArgs.
func (IngestTargetedArgs) Kind() string { return "ingest_targeted" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (IngestTargetedArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: QueueIngest, MaxAttempts: 1}
}

// UsageArgs checks the Event Registry token balance.
type UsageArgs struct{}

// Kind implements river.JobArgs.
func (UsageArgs) Kind() string { return "er_usage" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (UsageArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: QueueIngest, MaxAttempts: 2}
}

// PruneArgs deletes old article bodies, stories and unattached articles.
type PruneArgs struct{}

// Kind implements river.JobArgs.
func (PruneArgs) Kind() string { return "prune" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (PruneArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: QueueIngest, MaxAttempts: 3}
}

// AnalyzeArgs analyzes pending stories.
type AnalyzeArgs struct{}

// Kind implements river.JobArgs.
func (AnalyzeArgs) Kind() string { return "analyze_stories" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (AnalyzeArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: QueueAnalyze, MaxAttempts: 3, UniqueOpts: whileActive}
}

// CurateUserArgs refreshes one user's feed. Unique per user while queued or running.
type CurateUserArgs struct {
	UserID string `json:"user_id" river:"unique"`
	Reason string `json:"reason"`
}

// Kind implements river.JobArgs.
func (CurateUserArgs) Kind() string { return "curate_user" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (CurateUserArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: whileActive}
}

// CurateActiveArgs enqueues refreshes for recently active users.
type CurateActiveArgs struct{}

// Kind implements river.JobArgs.
func (CurateActiveArgs) Kind() string { return "curate_active" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (CurateActiveArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 1} }

// DistillMemoArgs folds a user's feedback into the memo. Unique per user while queued or running.
type DistillMemoArgs struct {
	UserID string `json:"user_id" river:"unique"`
}

// Kind implements river.JobArgs.
func (DistillMemoArgs) Kind() string { return "distill_memo" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (DistillMemoArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: whileActive}
}

// MemoDailyArgs distills memos of active users with new feedback since their last memo.
type MemoDailyArgs struct{}

// Kind implements river.JobArgs.
func (MemoDailyArgs) Kind() string { return "memo_daily" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (MemoDailyArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 1} }

// ResolveInterestArgs resolves a custom interest into search terms.
type ResolveInterestArgs struct {
	InterestID int64 `json:"interest_id" river:"unique"`
}

// Kind implements river.JobArgs.
func (ResolveInterestArgs) Kind() string { return "resolve_interest" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (ResolveInterestArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: whileActive}
}

// BudgetCheckArgs sends monthly AI budget alerts.
type BudgetCheckArgs struct{}

// Kind implements river.JobArgs.
func (BudgetCheckArgs) Kind() string { return "budget_check" }

// InsertOpts implements river.JobArgsWithInsertOpts.
func (BudgetCheckArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: 1} }
