package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/defaustok/humanhistory/server/internal/feed"
	"github.com/defaustok/humanhistory/server/internal/profile"
	"github.com/defaustok/humanhistory/server/internal/store"
	"github.com/defaustok/humanhistory/server/internal/testdb"
)

func (e *env) storyOf(itemID int64) int64 {
	e.t.Helper()
	return int64(e.count(`SELECT story_id FROM feed_items WHERE id = $1`, itemID))
}

// card gives a user a card for a story and returns its id.
func (e *env) card(userID string, storyID int64, headline string) int64 {
	e.t.Helper()
	return int64(e.count(`INSERT INTO feed_items (user_id, story_id, headline, bottom_line, priority)
		VALUES ($1, $2, $3, 'Итог.', 'normal') RETURNING id`, userID, storyID, headline))
}

func (e *env) jobs(kind, args string) int {
	e.t.Helper()
	return e.count(`SELECT count(*) FROM river_job WHERE kind = $1 AND args @> $2::jsonb AND priority = 1`, kind, args)
}

func mustJSON(v any) []byte {
	b, _ := json.Marshal(v)
	return b
}

// spendDeep uses up (or, with 0, frees) today's deep budget of the test server ($1).
func (e *env) spendDeep(usd float64) {
	e.t.Helper()
	e.exec(`DELETE FROM llm_calls`)
	if usd > 0 {
		if err := e.st.RecordCall(context.Background(), store.LLMCall{Stage: "explain", Model: "claude-opus-5-5", CostUSD: usd}); err != nil {
			e.t.Fatal(err)
		}
	}
}

func cardExplainer(e *env, token string, itemID int64) any {
	e.t.Helper()
	for _, it := range e.expect(http.MethodGet, "/v1/feed?limit=50", token, nil, http.StatusOK)["items"].([]any) {
		if c := it.(map[string]any); c["id"] == float64(itemID) {
			return c["explainer"]
		}
	}
	e.t.Fatalf("card %d not in the feed", itemID)
	return nil
}

func TestExplainerEndpoint(t *testing.T) {
	e := newEnv(t)
	userID, token := testdb.User(t, e.st, "explain@example.com", true)
	ruID, ruToken := testdb.User(t, e.st, "ru@example.com", true)
	e.exec(`UPDATE profiles SET language = 'ru', style = 'context' WHERE user_id = $1`, ruID)
	ids := e.seedFeed(userID, 2, nil)
	item, storyID := ids[0], e.storyOf(ids[0])
	path := fmt.Sprintf("/v1/feed/%d/explainer", item)

	// Another reader's card and a hidden card are not found; a reader who hasn't onboarded is sent to onboarding.
	e.expectError(http.MethodGet, path, ruToken, nil, http.StatusNotFound, "not_found")
	_, newToken := testdb.User(t, e.st, "new@example.com", false)
	e.expectError(http.MethodGet, path, newToken, nil, http.StatusConflict, "onboarding_required")
	e.exec(`UPDATE feed_items SET hidden = true WHERE id = $1`, ids[1])
	e.expectError(http.MethodGet, fmt.Sprintf("/v1/feed/%d/explainer", ids[1]), token, nil, http.StatusNotFound, "not_found")

	// No explainer: the first open asks for one at the reader's priority; polling doesn't ask again.
	for range 2 {
		if out := e.expect(http.MethodGet, path, token, nil, http.StatusAccepted); out["status"] != "preparing" {
			t.Fatalf("status %v", out)
		}
	}
	if n := e.jobs("explain_story", fmt.Sprintf(`{"story_id":%d}`, storyID)); n != 1 {
		t.Fatalf("explain jobs %d", n)
	}
	if s := cardExplainer(e, token, item); s != "preparing" {
		t.Fatalf("card state %v", s)
	}

	// Today's deep budget is used up: deferred.
	e.spendDeep(1.5)
	if out := e.expect(http.MethodGet, path, token, nil, http.StatusAccepted); out["status"] != "deferred" {
		t.Fatalf("status %v", out)
	}
	e.spendDeep(0)

	// Written: English readers get it at once, sources in the explainer's order.
	var articles []int64
	if err := e.st.Pool.QueryRow(context.Background(), `SELECT array_agg(id ORDER BY id DESC) FROM articles WHERE story_id = $1`, storyID).
		Scan(&articles); err != nil {
		t.Fatal(err)
	}
	ex := feed.Explainer{WhatHappened: "The bank cut rates.", WhyItMatters: "Loans get cheaper.", Context: []string{}, Terms: []feed.Term{},
		Consequences: []feed.Consequence{{Text: "Mortgages fall", Horizon: "months", Likelihood: "likely", Who: "borrowers"}},
		Watch:        []string{"The next meeting on 18 December"}, Unclear: []string{}}
	e.exec(`INSERT INTO story_explainers (story_id, version, content, article_count, article_ids) VALUES ($1, 1, $2, 2, $3)`,
		storyID, mustJSON(ex), articles)
	out := e.expect(http.MethodGet, path, token, nil, http.StatusOK)
	src := out["sources"].([]any)
	if out["item_id"] != float64(item) || out["story_id"] != float64(storyID) || out["version"] != 1.0 || out["headline"] != "Card 0" ||
		out["what_happened"] != ex.WhatHappened || len(out["consequences"].([]any)) != 1 || out["what_changed"] != nil || out["source_count"] != 2.0 ||
		len(src) != 2 || src[0].(map[string]any)["domain"] != "kyivindependent.com" || out["updated_at"] == nil {
		t.Fatalf("explainer %v", out)
	}
	if s := cardExplainer(e, token, item); s != "ready" {
		t.Fatalf("card state %v", s)
	}

	// A Russian reader waits for the translation of the same explainer, then gets it.
	ruItem := e.card(ruID, storyID, "Ставка снижена")
	ruPath := fmt.Sprintf("/v1/feed/%d/explainer", ruItem)
	if out := e.expect(http.MethodGet, ruPath, ruToken, nil, http.StatusAccepted); out["status"] != "preparing" {
		t.Fatalf("status %v", out)
	}
	if n := e.jobs("localize_view", fmt.Sprintf(`{"view":"explainer","id":%d,"version":1,"lang":"ru","style":"context"}`, storyID)); n != 1 {
		t.Fatalf("localize jobs %d", n)
	}
	ru := ex
	ru.WhatHappened = "Банк снизил ставку."
	e.exec(`INSERT INTO explainer_views (story_id, version, lang, style, content) VALUES ($1, 1, 'ru', 'context', $2)`, storyID, mustJSON(ru))
	if out := e.expect(http.MethodGet, ruPath, ruToken, nil, http.StatusOK); out["what_happened"] != ru.WhatHappened || out["headline"] != "Ставка снижена" {
		t.Fatalf("russian explainer %v", out)
	}

	// A re-explained story says what changed.
	ex.WhatChanged = "A second cut followed."
	e.exec(`INSERT INTO story_explainers (story_id, version, content, article_count, article_ids) VALUES ($1, 2, $2, 6, $3)`,
		storyID, mustJSON(ex), articles)
	if out := e.expect(http.MethodGet, path, token, nil, http.StatusOK); out["version"] != 2.0 || out["what_changed"] != ex.WhatChanged {
		t.Fatalf("second version %v", out)
	}
}

func TestBriefingEndpoint(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	profiles := &profile.Repo{Pool: e.st.Pool}
	userID, token := testdb.User(t, e.st, "brief@example.com", true)
	ruID, ruToken := testdb.User(t, e.st, "brief-ru@example.com", true)
	e.exec(`UPDATE profiles SET language = 'ru', style = 'simple' WHERE user_id = $1`, ruID)
	in, _, _ := profiles.AddInterest(ctx, userID, "topic", "world", "World")
	ruIn, _, _ := profiles.AddInterest(ctx, ruID, "topic", "world", "World")
	path := fmt.Sprintf("/v1/interests/%d/briefing", in.ID)

	e.expectError(http.MethodGet, path, ruToken, nil, http.StatusNotFound, "not_found")
	e.expectError(http.MethodGet, "/v1/interests/999999/briefing", token, nil, http.StatusNotFound, "not_found")
	_, newToken := testdb.User(t, e.st, "brief-new@example.com", false)
	e.expectError(http.MethodGet, path, newToken, nil, http.StatusConflict, "onboarding_required")

	// Two stories in 72 hours are too few.
	ids := e.seedFeed(userID, 2, &in.ID)
	e.expect(http.MethodGet, path, token, nil, http.StatusNoContent)
	if e.count(`SELECT count(*) FROM briefing_scopes WHERE scope = 'topic:world' AND last_viewed_at > now() - interval '1 minute'`) != 1 {
		t.Fatal("the view is not recorded")
	}

	// A third story: the first open asks for a briefing; polling doesn't ask again.
	extra := int64(e.count(`INSERT INTO stories (event_uri, article_count, source_count, topics, significance, analysis, analyzed_at,
		analyzed_article_count, last_seen) VALUES ('ev-extra', 1, 1, '{world}', 60, '{"title":"Extra"}', now(), 1, now()) RETURNING id`))
	for range 2 {
		if out := e.expect(http.MethodGet, path, token, nil, http.StatusAccepted); out["status"] != "preparing" {
			t.Fatalf("status %v", out)
		}
	}
	if n := e.jobs("brief_scope", `{"scope":"topic:world"}`); n != 1 {
		t.Fatalf("brief jobs %d", n)
	}
	e.spendDeep(1.5)
	if out := e.expect(http.MethodGet, path, token, nil, http.StatusAccepted); out["status"] != "deferred" {
		t.Fatalf("status %v", out)
	}
	e.spendDeep(0)

	// Written: each force links to the reader's cards, or shows the story's title.
	s0 := e.storyOf(ids[0])
	b := feed.Briefing{Summary: "Talks stall.", Changed: []string{}, Watch: []string{"A vote on Friday"},
		Forces:      []feed.Force{{Title: "Talks stall", Explanation: "Both sides wait.", Trend: "rising", StoryIDs: []int64{s0, extra}}},
		StoryTitles: []feed.StoryTitle{{StoryID: s0, Title: "Talks"}, {StoryID: extra, Title: "Extra title"}}}
	briefingID := e.count(`INSERT INTO briefings (scope, version, content, story_ids) VALUES ('topic:world', 1, $1, $2) RETURNING id`,
		mustJSON(b), []int64{s0, e.storyOf(ids[1]), extra})
	out := e.expect(http.MethodGet, path, token, nil, http.StatusOK)
	stories := out["forces"].([]any)[0].(map[string]any)["stories"].([]any)
	first, second := stories[0].(map[string]any), stories[1].(map[string]any)
	if out["interest_id"] != float64(in.ID) || out["title"] != "World" || out["summary"] != b.Summary || out["story_count"] != 3.0 ||
		first["item_id"] != float64(ids[0]) || first["headline"] != "Card 0" || second["item_id"] != nil || second["headline"] != "Extra title" ||
		len(out["changed"].([]any)) != 0 {
		t.Fatalf("briefing %v", out)
	}

	// A Russian follower of the same topic waits for the translation, then gets it.
	ruPath := fmt.Sprintf("/v1/interests/%d/briefing", ruIn.ID)
	if out := e.expect(http.MethodGet, ruPath, ruToken, nil, http.StatusAccepted); out["status"] != "preparing" {
		t.Fatalf("status %v", out)
	}
	if n := e.jobs("localize_view", fmt.Sprintf(`{"view":"briefing","id":%d,"lang":"ru","style":"simple"}`, briefingID)); n != 1 {
		t.Fatalf("localize jobs %d", n)
	}
	ru := b
	ru.Summary = "Переговоры буксуют."
	ru.StoryTitles = []feed.StoryTitle{{StoryID: s0, Title: "Переговоры"}, {StoryID: extra, Title: "Ещё одна"}}
	e.exec(`INSERT INTO briefing_views (briefing_id, lang, style, content) VALUES ($1, 'ru', 'simple', $2)`, briefingID, mustJSON(ru))
	out = e.expect(http.MethodGet, ruPath, ruToken, nil, http.StatusOK)
	stories = out["forces"].([]any)[0].(map[string]any)["stories"].([]any)
	if out["title"] != "Мир" || out["summary"] != ru.Summary || stories[0].(map[string]any)["item_id"] != nil ||
		stories[0].(map[string]any)["headline"] != "Переговоры" {
		t.Fatalf("russian briefing %v", out)
	}

	// A briefing older than 72 hours is not shown: a new one is on its way.
	e.exec(`UPDATE briefings SET created_at = now() - interval '73 hours'`)
	e.expect(http.MethodGet, path, token, nil, http.StatusAccepted)
}
