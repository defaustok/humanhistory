package feed

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/textutil"
	"github.com/defaustok/humanhistory/server/prompts"
)

const (
	// MemoMaxWords and MemoMaxChars bound the memo (the API accepts up to 1,500 characters from the user).
	MemoMaxWords = 150
	MemoMaxChars = 1500
	// MemoEventThreshold is how many explicit feedback events trigger a distillation.
	MemoEventThreshold = 10
)

// explicitKinds are the feedback events that count toward a memo refresh.
var explicitKinds = []string{"like", "dislike", "save", "hide", "tune"}

// MemoSchema is the structured-output schema of a memo call.
var MemoSchema = map[string]any{
	"type": "object", "additionalProperties": false, "required": []string{"memo"},
	"properties": map[string]any{"memo": map[string]any{"type": "string"}},
}

// Reaction is one explicit feedback event with its story title.
type Reaction struct {
	Kind   string
	Reason string
	Title  string
	At     time.Time
}

// MemoMaterial is everything the distiller reads.
type MemoMaterial struct {
	Current     string
	UserWritten string // the user's latest own memo edit since the last reset
	Reactions   []Reaction
	Tunes       []string
	Liked       []Weighted
	Disliked    []Weighted
}

// MemoInput renders the material for the model.
func MemoInput(m MemoMaterial) string {
	var b strings.Builder
	b.WriteString("<current_memo>\n")
	b.WriteString(orNone(m.Current))
	b.WriteString("\n</current_memo>\n\n<written_by_reader>\n")
	b.WriteString(orNone(m.UserWritten))
	b.WriteString("\n</written_by_reader>\n\n<tuning_requests oldest_first=\"true\">\n")
	if len(m.Tunes) == 0 {
		b.WriteString("(none)\n")
	}
	for _, t := range m.Tunes {
		fmt.Fprintf(&b, "- %s\n", t)
	}
	b.WriteString("</tuning_requests>\n\n<recent_reactions newest_first=\"true\">\n")
	if len(m.Reactions) == 0 {
		b.WriteString("(none)\n")
	}
	for _, r := range m.Reactions {
		line := r.Kind
		if r.Reason != "" {
			line += " (reason: " + r.Reason + ")"
		}
		fmt.Fprintf(&b, "- %s: %s\n", line, orNone(r.Title))
	}
	b.WriteString("</recent_reactions>\n\n<learned_preferences>\n")
	for _, w := range m.Liked {
		fmt.Fprintf(&b, "+ %s %q %.1f\n", w.Kind, w.Key, w.Weight)
	}
	for _, w := range m.Disliked {
		fmt.Fprintf(&b, "- %s %q %.1f\n", w.Kind, w.Key, w.Weight)
	}
	if len(m.Liked)+len(m.Disliked) == 0 {
		b.WriteString("(none)\n")
	}
	b.WriteString("</learned_preferences>\n")
	return b.String()
}

func orNone(s string) string {
	if strings.TrimSpace(s) == "" {
		return "(none)"
	}
	return strings.TrimSpace(s)
}

// CleanMemo normalizes whitespace and enforces the word and character limits.
func CleanMemo(s string) string {
	paras := strings.Split(strings.ReplaceAll(s, "\r\n", "\n"), "\n")
	var kept []string
	for _, p := range paras {
		if p = strings.Join(strings.Fields(p), " "); p != "" {
			kept = append(kept, p)
		}
	}
	out := strings.Join(kept, "\n")
	if textutil.WordCount(out) > MemoMaxWords {
		out = textutil.TruncateWords(out, MemoMaxWords)
	}
	if r := []rune(out); len(r) > MemoMaxChars {
		out = string(r[:MemoMaxChars])
	}
	return out
}

// Distiller folds feedback into the user's memo.
type Distiller struct {
	Profiles *profile.Repo
	LLM      llm.JSONCaller
	Model    string
	Budget   *Budget
	Log      *slog.Logger
}

// Distill rewrites the memo from recent feedback. It returns ErrBudget when the user is over budget.
func (d *Distiller) Distill(ctx context.Context, userID string) (string, error) {
	now := time.Now().UTC()
	ok, err := d.Budget.UserAllowed(ctx, userID, now)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ErrBudget
	}
	p, err := d.Profiles.Get(ctx, userID)
	if err != nil {
		return "", err
	}
	if p == nil {
		return "", ErrNotOnboarded
	}
	m, err := LoadMemoMaterial(ctx, d.Profiles.Pool, userID, p.Memo, now)
	if err != nil {
		return "", err
	}
	var out struct {
		Memo string `json:"memo"`
	}
	if err := d.LLM.JSON(ctx, llm.Call{
		Stage: "memo", Model: d.Model, System: prompts.Memo, User: MemoInput(m), Schema: MemoSchema, MaxTokens: 1500, UserID: userID,
	}, &out); err != nil {
		return "", err
	}
	memo := CleanMemo(out.Memo)
	if err := d.Profiles.SetMemo(ctx, userID, memo, false); err != nil {
		return "", err
	}
	d.Log.Info("memo distilled", "user", userID, "words", textutil.WordCount(memo))
	return memo, nil
}

// LoadMemoMaterial gathers the distiller's input. Everything before the user's last memo reset is ignored.
func LoadMemoMaterial(ctx context.Context, q Querier, userID, current string, now time.Time) (MemoMaterial, error) {
	m := MemoMaterial{Current: current}
	var reset time.Time
	_ = q.QueryRow(ctx, `SELECT coalesce(max(created_at), 'epoch'::timestamptz) FROM feedback_events WHERE user_id = $1 AND kind = 'memo_reset'`, userID).Scan(&reset)
	_ = q.QueryRow(ctx, `SELECT coalesce((SELECT text FROM feedback_events WHERE user_id = $1 AND kind = 'memo_edit' AND created_at > $2
		ORDER BY created_at DESC LIMIT 1), '')`, userID, reset).Scan(&m.UserWritten)

	rows, err := q.Query(ctx, `
		SELECT e.kind, coalesce(e.reason,''), coalesce(s.analysis->>'title', f.headline, ''), e.created_at
		FROM feedback_events e
		LEFT JOIN stories s ON s.id = e.story_id
		LEFT JOIN feed_items f ON f.id = e.item_id
		WHERE e.user_id = $1 AND e.kind = ANY($2) AND e.kind <> 'tune' AND e.created_at > $3
		ORDER BY e.created_at DESC LIMIT 40`, userID, explicitKinds, reset)
	if err != nil {
		return m, fmt.Errorf("memo reactions: %w", err)
	}
	for rows.Next() {
		var r Reaction
		if err := rows.Scan(&r.Kind, &r.Reason, &r.Title, &r.At); err != nil {
			rows.Close()
			return m, err
		}
		m.Reactions = append(m.Reactions, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return m, err
	}
	trows, err := q.Query(ctx, `SELECT text FROM (
		  SELECT text, created_at FROM feedback_events WHERE user_id = $1 AND kind = 'tune' AND text <> '' AND created_at > $2
		  ORDER BY created_at DESC LIMIT 10) t ORDER BY created_at`, userID, reset)
	if err != nil {
		return m, fmt.Errorf("memo tunes: %w", err)
	}
	for trows.Next() {
		var s string
		if err := trows.Scan(&s); err != nil {
			trows.Close()
			return m, err
		}
		m.Tunes = append(m.Tunes, s)
	}
	trows.Close()
	aff, err := LoadAffinities(ctx, q, userID, now)
	if err != nil {
		return m, err
	}
	m.Liked, m.Disliked = aff.Top(8)
	if len(m.Disliked) > 5 {
		m.Disliked = m.Disliked[:5]
	}
	return m, trows.Err()
}

// ExplicitEventsSince counts likes, dislikes, saves, hides and tunes since t (nil = ever).
func ExplicitEventsSince(ctx context.Context, q Querier, userID string, since *time.Time) (int, error) {
	var n int
	err := q.QueryRow(ctx, `SELECT count(*) FROM feedback_events WHERE user_id = $1 AND kind = ANY($2)
		AND ($3::timestamptz IS NULL OR created_at > $3)`, userID, explicitKinds, since).Scan(&n)
	return n, err
}
