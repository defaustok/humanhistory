# Glyphier API contract (Go `api` ⇄ Next.js `web`)

The Go API is **private**: it is reachable only over Railway's private network at `INTERNAL_API_URL` (e.g. `http://api.railway.internal:8080`). The browser never calls it directly.

The browser calls same-origin `/api/backend/<path>`. That Next route handler (`web/app/api/backend/[...path]/route.ts`) does four things:
1. Checks CSRF on mutations: `Origin` must be a trusted origin, or `Sec-Fetch-Site: same-origin`.
2. Resolves the better-auth session with `auth.api.getSession`. Without one it answers `401`.
3. Strips client-sent `cookie`, `authorization`, `x-session-token` and `x-forwarded-*`.
4. Forwards to `INTERNAL_API_URL/<path>` with **`X-Session-Token: <session.session.token>`**. That is the raw token from the `session` table, not the signed cookie value.

Go authenticates every `/v1/*` request except `/v1/topics` with:
```sql
SELECT u.id, u.email, s.created_at FROM session s JOIN users u ON u.id = s.user_id
WHERE s.token = $1 AND s.expires_at > now() AND u.is_active
```
If no row matches, it answers `401 {"error":"unauthorized"}`.

Errors are always `{"error":"<code>"}`. The codes are `unauthorized`, `not_found`, `bad_request`, `onboarding_required`, `limit` and `internal`.

Times are RFC 3339 in UTC. IDs: user IDs are UUID strings, everything else is a JSON integer.

---

## Catalog (no auth)

### `GET /v1/topics`
`200`:
```json
{
  "topics":    [{"key": "ai", "label": {"en": "Artificial intelligence", "ru": "Искусственный интеллект"}}],
  "styles":    [{"key": "brief", "label": {"en": "Brief", "ru": "Коротко"}, "description": {"en": "…", "ru": "…"}}],
  "languages": [{"code": "en", "name": "English"}, {"code": "ru", "name": "Русский"}]
}
```

**Topic keys** (fixed catalog; the Go source of truth is `server/internal/feed/catalog.go`):
`world, politics, conflicts, business, markets, startups, technology, ai, science, space, health, climate, energy, law, society, education, culture, entertainment, gaming, sports, cars, travel, food, crypto`.

**Style keys:**

| Key | Style |
|---|---|
| `brief` | Facts first, 2–3 sentences |
| `context` | Background and what it means |
| `simple` | Plain words, terms explained |
| `story` | Narrative, human angle |

**Content languages** (the profile's `language`; UI strings exist for `en` and `ru`, everything else falls back to `en`):
`en, ru, uk, es, de, fr, pt, it, pl, tr, ar, zh, ja`.

---

## Me and onboarding

### `GET /v1/me`
`200`:
```json
{
  "user": {"id": "uuid", "email": "a@b.c", "name": ""},
  "profile": {"language": "ru", "country": "UA", "style": "context", "onboarded": true, "memo": "…", "memo_updated_at": null},
  "interests": [Interest]
}
```
`profile` is `null` until the first `PUT /v1/me/profile`. The web app sends the user to `/onboarding` while `profile` is `null` or `profile.onboarded` is `false`.

### `PUT /v1/me/profile`
Body: `{"language":"ru","country":"UA","style":"context","onboarded":true}`. Every field is optional; only the fields sent are updated. `country` is ISO 3166-1 alpha-2 or `""`. Unknown language or style codes get `400`. `onboarded: true` sets `onboarded_at` on the first call.
`200` → the `profile` object.

### `Interest`
```json
{"id": 12, "kind": "topic", "topic_key": "ai", "label": "Artificial intelligence", "position": 0}
```
For `kind: "custom"`, `topic_key` is `null` and `label` is the user's own text, e.g. `"Formula 1"`.

### `GET /v1/me/interests` → `{"interests":[Interest]}`, ordered by `position`.

### `POST /v1/me/interests`
Body: `{"kind":"topic","topic_key":"ai"}` or `{"kind":"custom","label":"Formula 1"}`.
- For a custom interest, Go resolves `label` into English search keywords and Event Registry concept URIs in the background. The response doesn't wait for that.
- Labels are 1–60 characters. A user can have at most 20 interests (`400 {"error":"limit"}`).
- `201` → `Interest`. A duplicate returns the existing one with `200`.

### `DELETE /v1/me/interests/{id}` → `204`.

### `PUT /v1/me/interests/order`
Body: `{"ids":[12, 9, 30]}` → `204`.

### `GET /v1/me/memo` → `{"memo":"…","updated_at":"…"|null}`
### `PUT /v1/me/memo`
Body: `{"memo":"…"}` (≤ 1,500 characters) → `204`. This is the user's own edit, and later AI distillations keep it.
### `DELETE /v1/me/memo` → `204`. Resets the memo and the learned affinities.

### `POST /v1/me/tune`
Body: `{"text":"more AI startups, less crypto"}` (≤ 300 characters) → `204`. The free text is stored as a `tune` feedback event and folded into the memo straight away (an async job).

### `DELETE /v1/me`
Body: `{"confirm_email":"a@b.c"}` → `204`. It needs a session created within the last 15 minutes, otherwise `403 {"error":"reauth_required"}`. It deletes the user, and every row cascades.

---

## Feed

### `FeedItem`
A card is built to be understood in about ten seconds: what happened and what it means (`bottom_line`), why it matters to this reader (`for_you`), and what is likely to happen next (`next`). The full explanation is loaded on demand from `GET /v1/feed/{id}/explainer`.
```json
{
  "id": 501,
  "story_id": 88,
  "interest_id": 12,
  "interest_label": "Artificial intelligence",
  "headline": "Nvidia's newest chips sell in China for triple the US price",
  "bottom_line": "US export bans are not stopping Chinese firms from getting top AI chips; they are making them far more expensive, which slows smaller Chinese labs most.",
  "for_you": "If you follow AI startups: the gap between US and Chinese labs now depends on smuggling costs, not on chip design.",
  "next": [
    {"text": "Washington tightens checks on resellers in Singapore and Malaysia", "horizon": "weeks", "likelihood": "likely"},
    {"text": "China speeds up subsidies for Huawei's own AI chips", "horizon": "months", "likelihood": "possible"}
  ],
  "what_changed": null,
  "explainer": "ready",
  "priority": "top",
  "is_update": false,
  "created_at": "2026-12-10T12:03:00Z",
  "story_updated_at": "2026-12-10T11:58:00Z",
  "source_count": 7,
  "sources": [{"name": "Kyiv Independent", "url": "https://…", "domain": "kyivindependent.com", "lang": "eng"}],
  "reaction": null,
  "saved": false,
  "seen": false
}
```
- **Text fields** are plain text in the user's language and style. `headline` is ≤ 12 words. `bottom_line` is 1–2 sentences. `for_you` is one sentence, and may be `""`.
- **`next`** has 0–2 items, each a consequence:
  - `text` is ≤ 20 words.
  - `horizon` is `days`, `weeks`, `months` or `years`.
  - `likelihood` is `likely`, `possible` or `unlikely`.
- **`what_changed`** is set only on update cards (`is_update: true`): 1–2 sentences saying what is new since the reader's earlier card and why it matters. Otherwise it is `null`.
- **`explainer`** is the state of the full explanation:
  - `ready`: written; the endpoint answers at once (or within seconds while it is translated).
  - `preparing`: being written; it usually takes 20–60 s.
  - `pending`: not started; opening the explainer starts it.
- **Other fields:**
  - `source_count` is the number of distinct outlets covering the story.
  - `sources` has 1–4 entries.
  - `reaction` is `"like"`, `"dislike"` or `null`.
- **Older cards** (written before 2026-12-11) have `next: []`. Their `bottom_line` and `for_you` carry the old `body` and `focus`.

### `Explainer`
The full explanation of a story, in the user's language and style.
```json
{
  "item_id": 501,
  "story_id": 88,
  "version": 2,
  "headline": "Nvidia's newest chips sell in China for triple the US price",
  "what_happened": "2–4 sentences: the facts, attributed where they are claims.",
  "why_it_matters": "2–4 sentences: the mechanism, i.e. what this changes and for whom, with numbers given a reference point.",
  "consequences": [
    {"text": "Smaller Chinese AI labs fall further behind, because they can't pay smuggling prices", "horizon": "months", "likelihood": "likely", "who": "Chinese AI startups"}
  ],
  "context": ["Short paragraph of background the reader needs to follow the story."],
  "terms": [{"term": "Export controls", "plain": "Government rules that ban selling certain goods to certain countries."}],
  "watch": ["The US Commerce Department's reseller rule, expected before January 20"],
  "unclear": ["The $2.7M price comes from one reseller quoted by DigiTimes; no other outlet has confirmed it."],
  "what_changed": null,
  "sources": [Source],
  "source_count": 7,
  "updated_at": "2026-12-10T12:40:00Z"
}
```
**Array sizes:**

| Field | Items |
|---|---|
| `consequences` | 2–5 |
| `context` | 0–3 |
| `terms` | 0–5 |
| `watch` | 0–3 |
| `unclear` | 0–3 |
| `sources` | 1–6 |

- **`what_changed`** is set when this explainer replaces an earlier version (the story grew).
- **`version`** increases each time the story is re-explained.
- **`source_count`** is the story's number of distinct outlets, the same value as `FeedItem.source_count`. `sources` lists only the reports the explainer was written from.

### `GET /v1/feed/{id}/explainer`
- `200` returns the `Explainer` for the caller's item. It uses the story's newest explainer, localized to the caller's current language and style.
- `202 {"status":"preparing"}` means it is being written or translated. The first request starts the work. Poll every 3 s.
- `202 {"status":"deferred"}` means today's budget for deep explanations is used up. The explanation will be written later, so poll no more than once a minute.
- `404 {"error":"not_found"}` means the item isn't the caller's, or it is hidden.
- `409 {"error":"onboarding_required"}` means the profile isn't onboarded, as on `GET /v1/feed`.

### `Briefing`
"Where things stand" for one of the caller's interests. It synthesizes the last 72 hours of stories in that area instead of listing headlines.
```json
{
  "interest_id": 12,
  "title": "Artificial intelligence",
  "summary": "1–2 sentences: the state of the area right now.",
  "forces": [
    {
      "title": "Export controls are biting",
      "explanation": "2–3 sentences: what is driving this and where it is heading.",
      "trend": "rising",
      "stories": [{"story_id": 88, "item_id": 501, "headline": "Nvidia's newest chips sell in China for triple the US price"}]
    }
  ],
  "changed": ["What is different from the day before, one sentence each"],
  "watch": ["Upcoming decisions, dates or numbers that will move this area"],
  "story_count": 9,
  "updated_at": "2026-12-10T12:00:00Z"
}
```
- **`forces`** has 3–5 items. Each has a `trend` of `rising`, `steady` or `easing`, and 1–4 `stories`.
- **Each story** links to the caller's card with `item_id` when the caller has one, and is `null` otherwise. Its `headline` is in the caller's language.
- **`changed`** and **`watch`** have 0–3 items each.

### `GET /v1/interests/{id}/briefing`
- `200` returns the `Briefing`. A topic interest shares one briefing with everyone who follows that topic; a custom interest has its own.
- `202 {"status":"preparing"}` means it is being written or translated. The first request starts the work. Poll every 3 s.
- `202 {"status":"deferred"}` means today's budget for deep explanations is used up. Poll no more than once a minute.
- `204` means there isn't enough news in this area yet (fewer than 3 analyzed stories in 72 h). Hide the panel.
- `404 {"error":"not_found"}` means the interest isn't the caller's.
- `409 {"error":"onboarding_required"}` means the profile isn't onboarded.

The briefing is refreshed in the background, at most every 3 hours, and only when at least 2 new significant stories have arrived.

### `GET /v1/feed?interest=<id|all|saved>&before=<cursor>&limit=20`
`200`:
```json
{"items":[FeedItem], "next_cursor":"opaque"|null, "refreshed_at":"…"|null, "refreshing":true}
```
- Newest first, hidden items excluded.
- `interest=saved` lists saved items.
- `refreshing` is true while a `curate_user` job is queued or running for this user.
- If the profile isn't onboarded: `409 {"error":"onboarding_required"}`.
- Opening the feed (`interest=all` without `before`) also enqueues a refresh when the last one was ≥ 15 minutes ago (same rules as `POST /v1/feed/refresh`).

### `GET /v1/feed/counts?since=<RFC3339>`
`200`:
```json
{"new": 3, "unread": {"all": 14, "12": 5, "9": 2}}
```
- `new` counts items created after `since`.
- `unread` counts items not yet seen (`seen_at IS NULL`, not hidden), keyed by interest ID as a string, plus `all`.

The web app polls this every 45 s while the tab is visible.

### `POST /v1/feed/refresh`
`202 {"status":"queued"}`. The other possible answers:
- `200 {"status":"fresh"}`: nothing new since the last refresh;
- `200 {"status":"running"}`;
- `429 {"error":"limit"}`: the user's daily AI budget is used up.

### `POST /v1/feed/events`
Body:
```json
{"events":[{"item_id":501,"kind":"impression"},{"item_id":501,"kind":"open"},{"item_id":501,"kind":"dwell","value_ms":23000},{"item_id":501,"kind":"click","url":"https://…"}]}
```
At most 100 events per call → `204`. `impression` sets `seen_at`, `open` (the reader opened the explainer) sets `opened_at`, and `dwell` adds to `dwell_ms`.

### `POST /v1/feed/{id}/feedback`
Body: `{"reaction":"like"}`, `{"reaction":"dislike","reason":"topic|source|story|country|other"}` or `{"reaction":null}` (undo) → `204`.

### `POST /v1/feed/{id}/save`
Body: `{"saved":true}` → `204`.

### `POST /v1/feed/{id}/hide` → `204`.

---

## Health
`GET /healthz` → `200 {"ok":true}` (no auth).
