package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/jobs"
	"github.com/defaustok/humanhistory/server/internal/llm"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

type env struct {
	t   *testing.T
	st  *store.Store
	srv *httptest.Server
}

func newEnv(t *testing.T) *env {
	t.Helper()
	st := testdb.New(t)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	rc, err := jobs.NewInsertOnly(st.Pool, log)
	if err != nil {
		t.Fatal(err)
	}
	q := &jobs.Queue{Client: rc, Pool: st.Pool, Profiles: &profile.Repo{Pool: st.Pool}, Budget: &feed.Budget{Store: st, DailyCapUSD: 0.03}}
	gov := &llm.Governor{Store: st, MonthlyCap: 500}
	deep := &llm.DeepBudget{Store: st, DailyCap: 1, Gov: gov}
	srv := httptest.NewServer(New(st, q, deep, gov, log).Router())
	t.Cleanup(srv.Close)
	return &env{t: t, st: st, srv: srv}
}

// do sends a request and decodes a JSON response into a generic map (nil for empty bodies).
func (e *env) do(method, path, token string, body any) (int, map[string]any) {
	e.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, e.srv.URL+path, rd)
	if token != "" {
		req.Header.Set("X-Session-Token", token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, _ := io.ReadAll(resp.Body)
	if len(raw) == 0 {
		return resp.StatusCode, nil
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		e.t.Fatalf("%s %s: bad JSON %q", method, path, raw)
	}
	return resp.StatusCode, out
}

func (e *env) expect(method, path, token string, body any, status int) map[string]any {
	e.t.Helper()
	got, out := e.do(method, path, token, body)
	if got != status {
		e.t.Fatalf("%s %s: status %d, want %d (%v)", method, path, got, status, out)
	}
	return out
}

func (e *env) expectError(method, path, token string, body any, status int, code string) {
	e.t.Helper()
	out := e.expect(method, path, token, body, status)
	if out["error"] != code {
		e.t.Fatalf("%s %s: error %v, want %q", method, path, out["error"], code)
	}
}

func (e *env) count(sql string, args ...any) int {
	e.t.Helper()
	var n int
	if err := e.st.Pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func (e *env) exec(sql string, args ...any) {
	e.t.Helper()
	if _, err := e.st.Pool.Exec(context.Background(), sql, args...); err != nil {
		e.t.Fatal(err)
	}
}

func TestAuth(t *testing.T) {
	e := newEnv(t)
	userID, token := testdb.User(t, e.st, "auth@example.com", true)

	e.expect(http.MethodGet, "/healthz", "", nil, http.StatusOK)
	topics := e.expect(http.MethodGet, "/v1/topics", "", nil, http.StatusOK)
	if n := len(topics["topics"].([]any)); n != 24 {
		t.Fatalf("topics = %d", n)
	}
	first := topics["topics"].([]any)[0].(map[string]any)
	if first["key"] != "world" || first["label"].(map[string]any)["ru"] == "" {
		t.Fatalf("topic shape %v", first)
	}
	if n := len(topics["styles"].([]any)); n != 4 {
		t.Fatalf("styles = %d", n)
	}
	if n := len(topics["languages"].([]any)); n != 13 {
		t.Fatalf("languages = %d", n)
	}

	e.expectError(http.MethodGet, "/v1/me", "", nil, http.StatusUnauthorized, "unauthorized")
	e.expectError(http.MethodGet, "/v1/me", "nope", nil, http.StatusUnauthorized, "unauthorized")
	me := e.expect(http.MethodGet, "/v1/me", token, nil, http.StatusOK)
	if me["user"].(map[string]any)["id"] != userID || me["user"].(map[string]any)["email"] != "auth@example.com" {
		t.Fatalf("me %v", me)
	}
	if e.count(`SELECT count(*) FROM profiles WHERE user_id = $1 AND last_active_at > now() - interval '1 minute'`, userID) != 1 {
		t.Fatal("last_active_at not touched")
	}

	e.exec(`UPDATE session SET expires_at = now() - interval '1 second' WHERE token = $1`, token)
	e.expectError(http.MethodGet, "/v1/me", token, nil, http.StatusUnauthorized, "unauthorized")
	e.exec(`UPDATE session SET expires_at = now() + interval '1 hour' WHERE token = $1`, token)
	e.exec(`UPDATE users SET is_active = false WHERE id = $1`, userID)
	e.expectError(http.MethodGet, "/v1/me", token, nil, http.StatusUnauthorized, "unauthorized")
	e.exec(`UPDATE users SET is_active = true WHERE id = $1`, userID)
	e.expect(http.MethodGet, "/v1/me", token, nil, http.StatusOK)
	e.expectError(http.MethodGet, "/v1/nothing", token, nil, http.StatusNotFound, "not_found")
}

func TestMeOnboardingInterestsMemo(t *testing.T) {
	e := newEnv(t)
	_, token := testdb.User(t, e.st, "new@example.com", false)

	me := e.expect(http.MethodGet, "/v1/me", token, nil, http.StatusOK)
	if me["profile"] != nil || len(me["interests"].([]any)) != 0 {
		t.Fatalf("fresh user %v", me)
	}
	e.expectError(http.MethodGet, "/v1/feed", token, nil, http.StatusConflict, "onboarding_required")
	e.expectError(http.MethodPost, "/v1/feed/refresh", token, nil, http.StatusConflict, "onboarding_required")

	for _, bad := range []map[string]any{{"language": "xx"}, {"style": "poem"}, {"country": "UKR"}} {
		e.expectError(http.MethodPut, "/v1/me/profile", token, bad, http.StatusBadRequest, "bad_request")
	}
	p := e.expect(http.MethodPut, "/v1/me/profile", token, map[string]any{"language": "ru", "country": "ua", "style": "context"}, http.StatusOK)
	if p["language"] != "ru" || p["country"] != "UA" || p["style"] != "context" || p["onboarded"] != false || p["memo_updated_at"] != nil {
		t.Fatalf("profile %v", p)
	}
	p = e.expect(http.MethodPut, "/v1/me/profile", token, map[string]any{"onboarded": true}, http.StatusOK)
	if p["onboarded"] != true || p["language"] != "ru" {
		t.Fatalf("onboarded %v", p)
	}

	// Interests.
	ai := e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "topic", "topic_key": "ai"}, http.StatusCreated)
	if ai["label"] != "Искусственный интеллект" || ai["topic_key"] != "ai" || ai["position"] != 0.0 {
		t.Fatalf("topic interest %v", ai)
	}
	dup := e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "topic", "topic_key": "ai"}, http.StatusOK)
	if dup["id"] != ai["id"] {
		t.Fatal("duplicate should return the existing interest")
	}
	f1 := e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "custom", "label": "  Formula   1 "}, http.StatusCreated)
	if f1["topic_key"] != nil || f1["label"] != "Formula 1" || f1["kind"] != "custom" {
		t.Fatalf("custom interest %v", f1)
	}
	if e.count(`SELECT count(*) FROM river_job WHERE kind = 'resolve_interest' AND (args->>'interest_id')::bigint = $1`, int64(f1["id"].(float64))) != 1 {
		t.Fatal("custom interest resolution not enqueued")
	}
	e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "custom", "label": "formula 1"}, http.StatusOK)
	e.expectError(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "custom", "label": strings.Repeat("я", 61)}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "custom", "label": "   "}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "topic", "topic_key": "astrology"}, http.StatusBadRequest, "bad_request")
	space := e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "topic", "topic_key": "space"}, http.StatusCreated)

	e.expect(http.MethodPut, "/v1/me/interests/order", token, map[string]any{"ids": []any{space["id"], ai["id"]}}, http.StatusNoContent)
	list := e.expect(http.MethodGet, "/v1/me/interests", token, nil, http.StatusOK)["interests"].([]any)
	var order []any
	for _, it := range list {
		order = append(order, it.(map[string]any)["id"])
	}
	if fmt.Sprint(order) != fmt.Sprint([]any{space["id"], ai["id"], f1["id"]}) {
		t.Fatalf("order %v", order)
	}
	e.expectError(http.MethodPut, "/v1/me/interests/order", token, map[string]any{"ids": []any{999999}}, http.StatusBadRequest, "bad_request")

	e.expect(http.MethodDelete, fmt.Sprintf("/v1/me/interests/%v", f1["id"]), token, nil, http.StatusNoContent)
	e.expectError(http.MethodDelete, fmt.Sprintf("/v1/me/interests/%v", f1["id"]), token, nil, http.StatusNotFound, "not_found")
	e.expectError(http.MethodDelete, "/v1/me/interests/abc", token, nil, http.StatusNotFound, "not_found")

	// The 20-interest limit.
	for i := 0; i < 18; i++ {
		e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "custom", "label": fmt.Sprintf("thing %d", i)}, http.StatusCreated)
	}
	e.expectError(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "custom", "label": "one too many"}, http.StatusBadRequest, "limit")

	// Memo.
	m := e.expect(http.MethodGet, "/v1/me/memo", token, nil, http.StatusOK)
	if m["memo"] != "" || m["updated_at"] != nil {
		t.Fatalf("empty memo %v", m)
	}
	e.expect(http.MethodPut, "/v1/me/memo", token, map[string]any{"memo": "Likes launches, skips celebrity news."}, http.StatusNoContent)
	m = e.expect(http.MethodGet, "/v1/me/memo", token, nil, http.StatusOK)
	if m["memo"] != "Likes launches, skips celebrity news." || m["updated_at"] == nil {
		t.Fatalf("memo %v", m)
	}
	e.expectError(http.MethodPut, "/v1/me/memo", token, map[string]any{"memo": strings.Repeat("a", 1501)}, http.StatusBadRequest, "bad_request")
	e.expect(http.MethodDelete, "/v1/me/memo", token, nil, http.StatusNoContent)
	if m = e.expect(http.MethodGet, "/v1/me/memo", token, nil, http.StatusOK); m["memo"] != "" || m["updated_at"] != nil {
		t.Fatalf("reset memo %v", m)
	}

	e.expect(http.MethodPost, "/v1/me/tune", token, map[string]any{"text": "more AI startups, less crypto"}, http.StatusNoContent)
	if e.count(`SELECT count(*) FROM river_job WHERE kind = 'distill_memo'`) != 1 || e.count(`SELECT count(*) FROM feedback_events WHERE kind = 'tune'`) != 1 {
		t.Fatal("tune not stored or memo not enqueued")
	}
	e.expectError(http.MethodPost, "/v1/me/tune", token, map[string]any{"text": ""}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, "/v1/me/tune", token, map[string]any{"text": strings.Repeat("x", 301)}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, "/v1/me/tune", token, "not an object", http.StatusBadRequest, "bad_request")

	me = e.expect(http.MethodGet, "/v1/me", token, nil, http.StatusOK)
	if len(me["interests"].([]any)) != 20 || me["profile"].(map[string]any)["onboarded"] != true {
		t.Fatalf("me after onboarding %v", me["profile"])
	}
}

// seedFeed creates n analyzed stories (2 sources each) and a card for each, newest last-created first. The cards are
// written like those from before 2026-12-11: body and focus copied into bottom_line and for_you, no next.
func (e *env) seedFeed(userID string, n int, interestID *int64) []int64 {
	e.t.Helper()
	ctx := context.Background()
	var ids []int64
	for i := 0; i < n; i++ {
		var sid, fid int64
		if err := e.st.Pool.QueryRow(ctx, `INSERT INTO stories (event_uri, article_count, source_count, topics, significance, analysis,
			analyzed_at, analyzed_article_count, last_seen) VALUES ($1, 2, 2, '{world}', 50, '{"title":"t"}', now(), 2, now()) RETURNING id`,
			fmt.Sprintf("ev-%s-%d", userID[:6], i)).Scan(&sid); err != nil {
			e.t.Fatal(err)
		}
		for j, src := range []string{"dw.com", "kyivindependent.com"} {
			e.exec(`INSERT INTO articles (uri, url, title, lang, source_uri, source_title, source_rank, published_at, story_id)
				VALUES ($1, $2, 'a', 'eng', $3, $4, $5, now(), $6)`, fmt.Sprintf("a-%d-%d", sid, j), "https://"+src+"/x", src, src, 100+j, sid)
		}
		if err := e.st.Pool.QueryRow(ctx, `INSERT INTO feed_items (user_id, story_id, interest_id, headline, body, focus, bottom_line, for_you,
			priority, created_at)
			VALUES ($1, $2, $3, $4, 'Body.', 'Focus.', 'Body.', 'Focus.', 'normal', now() - make_interval(mins => $5)) RETURNING id`,
			userID, sid, interestID, fmt.Sprintf("Card %d", i), n-i).Scan(&fid); err != nil {
			e.t.Fatal(err)
		}
		ids = append(ids, fid)
	}
	return ids
}

func TestFeedListingFeedbackAndRefresh(t *testing.T) {
	e := newEnv(t)
	userID, token := testdb.User(t, e.st, "feed@example.com", true)
	_, otherToken := testdb.User(t, e.st, "other@example.com", true)
	in, _, err := (&profile.Repo{Pool: e.st.Pool}).AddInterest(context.Background(), userID, "topic", "world", "World")
	if err != nil {
		t.Fatal(err)
	}
	ids := e.seedFeed(userID, 25, &in.ID)

	// Pagination: newest first, 10 + 10 + 5.
	var got []any
	cursor := ""
	for page := 0; ; page++ {
		path := "/v1/feed?limit=10"
		if cursor != "" {
			path += "&before=" + cursor
		}
		out := e.expect(http.MethodGet, path, token, nil, http.StatusOK)
		items := out["items"].([]any)
		got = append(got, items...)
		if page == 0 {
			first := items[0].(map[string]any)
			if first["headline"] != "Card 24" || first["interest_label"] != "World" || first["is_update"] != false ||
				len(first["sources"].([]any)) != 2 || first["reaction"] != nil || first["seen"] != false || out["refreshing"] != false {
				t.Fatalf("first card %v / %v", first, out["refreshing"])
			}
			src := first["sources"].([]any)[0].(map[string]any)
			if src["domain"] != "dw.com" || src["url"] != "https://dw.com/x" {
				t.Fatalf("source %v", src)
			}
			next, isList := first["next"].([]any)
			if first["bottom_line"] != "Body." || first["for_you"] != "Focus." || !isList || len(next) != 0 ||
				first["what_changed"] != nil || first["explainer"] != "pending" || first["source_count"] != 2.0 {
				t.Fatalf("an old card %v", first)
			}
			if _, ok := first["body"]; ok {
				t.Fatal("body is gone from the contract")
			}
		}
		if out["next_cursor"] == nil {
			break
		}
		cursor = out["next_cursor"].(string)
	}
	if len(got) != 25 {
		t.Fatalf("paged %d items", len(got))
	}
	e.expectError(http.MethodGet, "/v1/feed?before=bm9wZQ", token, nil, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodGet, "/v1/feed?limit=0", token, nil, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodGet, "/v1/feed?interest=abc", token, nil, http.StatusBadRequest, "bad_request")
	if n := len(e.expect(http.MethodGet, fmt.Sprintf("/v1/feed?interest=%d", in.ID), token, nil, http.StatusOK)["items"].([]any)); n != 20 {
		t.Fatalf("interest page = %d", n)
	}
	if n := len(e.expect(http.MethodGet, "/v1/feed", otherToken, nil, http.StatusOK)["items"].([]any)); n != 0 {
		t.Fatalf("other user sees %d cards", n)
	}

	// Counts and events.
	c := e.expect(http.MethodGet, "/v1/feed/counts", token, nil, http.StatusOK)
	unread := c["unread"].(map[string]any)
	if c["new"] != 0.0 || unread["all"] != 25.0 || unread[fmt.Sprint(in.ID)] != 25.0 {
		t.Fatalf("counts %v", c)
	}
	evs := []map[string]any{
		{"item_id": ids[0], "kind": "impression"}, {"item_id": ids[1], "kind": "impression"}, {"item_id": ids[1], "kind": "impression"},
		{"item_id": ids[2], "kind": "open"}, {"item_id": ids[2], "kind": "dwell", "value_ms": 23000},
		{"item_id": ids[2], "kind": "click", "url": "https://dw.com/x"},
	}
	e.expect(http.MethodPost, "/v1/feed/events", token, map[string]any{"events": evs}, http.StatusNoContent)
	if c = e.expect(http.MethodGet, "/v1/feed/counts?since=2000-01-01T00:00:00Z", token, nil, http.StatusOK); c["unread"].(map[string]any)["all"] != 22.0 || c["new"] != 25.0 {
		t.Fatalf("counts after events %v", c)
	}
	if e.count(`SELECT dwell_ms FROM feed_items WHERE id = $1 AND opened_at IS NOT NULL`, ids[2]) != 23000 {
		t.Fatal("dwell/open not stored")
	}
	e.expectError(http.MethodGet, "/v1/feed/counts?since=yesterday", token, nil, http.StatusBadRequest, "bad_request")
	many := make([]map[string]any, 101)
	for i := range many {
		many[i] = map[string]any{"item_id": ids[0], "kind": "impression"}
	}
	e.expectError(http.MethodPost, "/v1/feed/events", token, map[string]any{"events": many}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, "/v1/feed/events", token, map[string]any{"events": []any{map[string]any{"item_id": ids[0], "kind": "stare"}}}, http.StatusBadRequest, "bad_request")
	// Another user's item IDs are ignored, not applied.
	e.expect(http.MethodPost, "/v1/feed/events", otherToken, map[string]any{"events": []any{map[string]any{"item_id": ids[5], "kind": "impression"}}}, http.StatusNoContent)
	if e.count(`SELECT count(*) FROM feed_items WHERE id = $1 AND seen_at IS NULL`, ids[5]) != 1 {
		t.Fatal("foreign impression applied")
	}

	// Feedback, save, hide.
	item := fmt.Sprintf("/v1/feed/%d", ids[3])
	e.expect(http.MethodPost, item+"/feedback", token, map[string]any{"reaction": "like"}, http.StatusNoContent)
	e.expect(http.MethodPost, item+"/feedback", token, map[string]any{"reaction": "dislike", "reason": "source"}, http.StatusNoContent)
	e.expectError(http.MethodPost, item+"/feedback", token, map[string]any{"reaction": "dislike", "reason": "mood"}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, item+"/feedback", token, map[string]any{"reaction": "love"}, http.StatusBadRequest, "bad_request")
	e.expectError(http.MethodPost, item+"/feedback", otherToken, map[string]any{"reaction": "like"}, http.StatusNotFound, "not_found")
	e.expectError(http.MethodPost, "/v1/feed/999999/feedback", token, map[string]any{"reaction": "like"}, http.StatusNotFound, "not_found")
	if e.count(`SELECT count(*) FROM feed_items WHERE id = $1 AND reaction = 'dislike'`, ids[3]) != 1 {
		t.Fatal("dislike not stored")
	}
	e.expect(http.MethodPost, item+"/feedback", token, map[string]any{"reaction": nil}, http.StatusNoContent)
	if e.count(`SELECT count(*) FROM feed_items WHERE id = $1 AND reaction IS NULL`, ids[3]) != 1 {
		t.Fatal("undo not stored")
	}
	e.expect(http.MethodPost, item+"/save", token, map[string]any{"saved": true}, http.StatusNoContent)
	e.expectError(http.MethodPost, item+"/save", token, map[string]any{}, http.StatusBadRequest, "bad_request")
	saved := e.expect(http.MethodGet, "/v1/feed?interest=saved", token, nil, http.StatusOK)["items"].([]any)
	if len(saved) != 1 || saved[0].(map[string]any)["saved"] != true {
		t.Fatalf("saved %v", saved)
	}
	e.expect(http.MethodPost, fmt.Sprintf("/v1/feed/%d/hide", ids[24]), token, nil, http.StatusNoContent)
	e.expectError(http.MethodPost, fmt.Sprintf("/v1/feed/%d/hide", ids[24]), otherToken, nil, http.StatusNotFound, "not_found")
	top := e.expect(http.MethodGet, "/v1/feed?limit=1", token, nil, http.StatusOK)["items"].([]any)[0].(map[string]any)
	if top["headline"] != "Card 23" {
		t.Fatalf("hidden card still listed: %v", top["headline"])
	}
	if e.count(`SELECT count(*) FROM affinities WHERE user_id = $1`, userID) == 0 {
		t.Fatal("feedback did not touch affinities")
	}

	// Refresh: nothing new → fresh; a new story → queued, then running; the feed shows refreshing.
	if out := e.expect(http.MethodPost, "/v1/feed/refresh", token, nil, http.StatusOK); out["status"] != "fresh" {
		t.Fatalf("refresh %v", out)
	}
	e.exec(`INSERT INTO stories (event_uri, article_count, source_count, topics, significance, analysis, analyzed_at, analyzed_article_count, last_seen)
		VALUES ('ev-new', 2, 2, '{world}', 70, '{"title":"new"}', now(), 2, now())`)
	if out := e.expect(http.MethodPost, "/v1/feed/refresh", token, nil, http.StatusAccepted); out["status"] != "queued" {
		t.Fatalf("refresh %v", out)
	}
	if out := e.expect(http.MethodPost, "/v1/feed/refresh", token, nil, http.StatusOK); out["status"] != "running" {
		t.Fatalf("refresh %v", out)
	}
	if out := e.expect(http.MethodGet, "/v1/feed", token, nil, http.StatusOK); out["refreshing"] != true {
		t.Fatal("refreshing flag not set")
	}
	// Over the daily budget: 429 limit.
	e.exec(`DELETE FROM river_job WHERE kind = 'curate_user'`)
	e.exec(`INSERT INTO llm_calls (user_id, stage, model, cost_usd) VALUES ($1, 'curate', 'm', 0.05)`, userID)
	e.expectError(http.MethodPost, "/v1/feed/refresh", token, nil, http.StatusTooManyRequests, "limit")

	// Opening the feed enqueues a refresh for a user with budget and new stories.
	if out := e.expect(http.MethodGet, "/v1/feed", otherToken, nil, http.StatusOK); out["refreshing"] != true {
		t.Fatal("open did not enqueue a refresh")
	}

	// Ten explicit events trigger a memo distillation.
	for i := 4; i < 14; i++ {
		e.expect(http.MethodPost, fmt.Sprintf("/v1/feed/%d/feedback", ids[i]), token, map[string]any{"reaction": "like"}, http.StatusNoContent)
	}
	if e.count(`SELECT count(*) FROM river_job WHERE kind = 'distill_memo' AND args->>'user_id' = $1`, userID) != 1 {
		t.Fatal("memo distillation not enqueued after 10 explicit events")
	}
}

func TestDeleteMe(t *testing.T) {
	e := newEnv(t)
	userID, token := testdb.User(t, e.st, "bye@example.com", true)
	e.seedFeed(userID, 3, nil)
	e.expect(http.MethodPost, "/v1/me/interests", token, map[string]any{"kind": "topic", "topic_key": "ai"}, http.StatusCreated)
	e.expect(http.MethodPut, "/v1/me/memo", token, map[string]any{"memo": "x"}, http.StatusNoContent)
	e.exec(`INSERT INTO affinities (user_id, kind, key, weight) VALUES ($1, 'topic', 'ai', 1)`, userID)

	e.expectError(http.MethodDelete, "/v1/me", token, map[string]any{"confirm_email": "someone@example.com"}, http.StatusBadRequest, "bad_request")
	e.exec(`UPDATE session SET created_at = now() - interval '16 minutes' WHERE token = $1`, token)
	e.expectError(http.MethodDelete, "/v1/me", token, map[string]any{"confirm_email": "bye@example.com"}, http.StatusForbidden, "reauth_required")
	e.exec(`UPDATE session SET created_at = now() WHERE token = $1`, token)
	e.expect(http.MethodDelete, "/v1/me", token, map[string]any{"confirm_email": "BYE@example.com"}, http.StatusNoContent)

	for _, table := range []string{"users WHERE id", "session WHERE user_id", "profiles WHERE user_id", "interests WHERE user_id",
		"feed_items WHERE user_id", "feedback_events WHERE user_id", "affinities WHERE user_id"} {
		if n := e.count(`SELECT count(*) FROM `+table+` = $1`, userID); n != 0 {
			t.Fatalf("%s: %d rows left", table, n)
		}
	}
	if e.count(`SELECT count(*) FROM stories`) != 3 {
		t.Fatal("shared stories must survive account deletion")
	}
	e.expectError(http.MethodGet, "/v1/me", token, nil, http.StatusUnauthorized, "unauthorized")
}
