# Glyphier — Execution Plan

> Glyphier (glyphier.com) is a personal, real-time AI news feed. It **replaces** HumanHistory, the daily AI essay; that plan is in git history before branch `glyphier`. The repo, Go module and Railway services keep the `humanhistory` name for now; only the product name in the UI changes. The approved owner plan is kept at `~/.claude/plans/declarative-nibbling-garden.md` (Russian); this file is the working English version.

## 1. Owner decisions (2026-12-10)

1. **Signup and onboarding.** Users sign up, then pick language, country, interests and writing style.
2. **Layout.** A vertical rail of the user's interests on the left, the feed in the center. New stories appear in real time.
3. **The feed is individual, but the AI does not rewrite every article.** It analyzes the stream, decides what matters to *this* user and what to focus on, and improves from that user's feedback.
4. **Platform:** web + PWA on the existing Next.js. The Go backend and Railway stay.
5. **Auth:** better-auth + Resend, following the DeGroshi project. Sign-in is a 6-digit email code (emailOTP, passwordless). Magic links were rejected because they open outside the installed PWA. Google sign-in may come later.
6. **News source:** NewsAPI.ai / Event Registry. The prototype runs on the free key (2,000 one-time tokens; its terms allow evaluation only), so the prototype is **invite-only** (`ALLOWED_EMAILS`). A paid plan (10K, $150/mo) must be bought before public launch.
7. **Publisher deny-list stays:** Reuters, AP, NYT, BBC and the Guardian are excluded from ingestion because their terms forbid AI use. Use `ignoreSourceUri`.
8. **Content shown:** an AI-written card per story, plus links to 1–4 original sources (name + URL). Never republish article text.

## 2. Architecture

```
NewsAPI.ai ─► [1 ingest, shared] ─► articles → stories ─► [2 analyze, shared, Haiku] ─► stories.analysis
                                                                         │
       profile + interests + memo + affinities ──────────────────────────┤
                                                                         ▼
                          [3 personal: candidates (SQL score) → curate (Haiku) → feed_items]
                                                                         ▲
                          feedback (like/dislike/save/hide/impression/open/dwell/tune) → affinities + memo
```

**1. Ingest (Go worker, River):**
- `minuteStreamArticles` (1 token per 100 articles), with the cursor `recentActivityArticlesUpdatesAfterTm` (≤ 4 h back) kept in `settings`.
- Filters: top sources (`endSourceRankPercentile`), `isDuplicateFilter=skipDuplicates`, the languages of active users (≤ 5, always including `eng`), `ignoreSourceUri` for the deny-list, and `INGEST_MAX_ARTICLES` per call (default 100).
- Articles group into stories by Event Registry `eventUri`.
- Targeted pulls for custom interests and user countries run every `INGEST_TARGETED_INTERVAL` (2 h), deduplicated across users.
- Token guard: check `/api/v1/usage` hourly. Below `ER_TOKEN_RESERVE` (300), stop ingesting and send a Telegram alert.
- Locally `INGEST_ENABLED=false`; tests use recorded fixtures.

**2. Analyze (Haiku 5.5, once per story):**
- Runs when a story reaches ≥ 2 articles from ≥ 2 sources, or has an article from a top-ranked source. It runs again when the story has grown ≥ 2× since the last analysis.
- Structured output: title, neutral English summary, facts, why it matters, kind, topics (catalog keys), entities, countries (alpha-2), significance 0–100.
- Chunks of 8 stories per call.

**3. Personal layer:**
- **Candidates:** stories from the last 48 h minus those already in the feed. The score is a weighted sum of:
  - interest match (topics/entities/keywords);
  - significance;
  - freshness decay;
  - home country and language;
  - learned affinities (topic, entity, source, country);
  - minus penalties.

  The top 40 go to curation.
- **Curate:** Haiku receives the profile, the memo and the candidates. It returns ~12 ordered picks; for each, a headline, a 3–5 sentence body and a focus line ("why it matters to you"), all in the user's language and style, plus the matching interest and a priority.
  - Only picked stories are written, and only for users who use the app.
  - Story growth produces an update card (`version` + 1).
- **When the feed refreshes:**
  - on opening the feed (≥ 15 min since the last refresh and new candidates exist);
  - every 2 h in the background for users active in the last 3 days;
  - from the refresh button.

  `USER_DAILY_AI_USD` (default 0.03) caps the spend per user per day.
- **Feedback:**
  - Explicit signals and implicit signals (impression, open, dwell, click) update `affinities` immediately, with a decay.
  - Every ~10 new feedback events, or daily, Haiku distills them into `profiles.memo` (≤ 150 words, English). The memo feeds curation.
  - The user can see, edit and reset the memo ("What Glyphier has learned about you").

## 3. Contracts
- **DB schema:** `server/internal/store/migrations/00002_glyphier.sql`. Go owns all tables, including better-auth's `users`, `session`, `account` and `verification`, which use snake_case columns. better-auth maps them in `web/lib/auth.ts` with `advanced.database.generateId: false`.
- **HTTP API:** `docs/API.md`. The browser → Next proxy → Go hop carries `X-Session-Token`.
- **Topics, styles and languages:** the catalogs in `docs/API.md`. The Go source of truth is `server/internal/feed/catalog.go`.

## 4. Models and cost
- Haiku 5.5 (`claude-haiku-5-5`, $0.10 / $0.50 per MTok at ≤ 100K prompt) handles analysis, curation and the memo. The monthly AI budget is still $300 (`llm.Governor`).
- Estimates: analysis ≈ $6/mo for the whole stream; curation ≈ $0.002 per refresh, capped at about $0.9 per user per month.
- Event Registry tokens: ~150–200 per day while live, so the free key lasts 10–13 days of live running.

## 5. Environment variables

| Service | Variables |
|---|---|
| **api** | `ROLE=api`, `PORT`, `DATABASE_URL` |
| **worker** | `ROLE=worker`, `DATABASE_URL`, `ANTHROPIC_API_KEY`, `NEWSAPI_AI_KEY`, `INGEST_ENABLED`, `INGEST_INTERVAL` (15m), `INGEST_TARGETED_INTERVAL` (2h), `INGEST_MAX_ARTICLES` (100), `ER_TOKEN_RESERVE` (300), `USER_DAILY_AI_USD` (0.03), `AI_MONTHLY_BUDGET_USD` (300), `CURATE_MODEL`/`ANALYZE_MODEL` (`claude-haiku-5-5`), `TELEGRAM_*` |
| **web** | `DATABASE_URL`, `BETTER_AUTH_SECRET` (≥ 32 characters), `BETTER_AUTH_URL` (`https://glyphier.com`), `INTERNAL_API_URL`, `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `ALLOWED_EMAILS` (comma-separated; empty = closed in production, open in dev), `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_UMAMI_*` |

## 6. Phases
1. Teardown and foundation: dump the prod DB, migration 00002, these docs.
2. Auth and onboarding.
3. Ingest and analyze.
4. Feed: candidates, curation, UI.
5. Feedback loop.
6. PWA and prototype launch: glyphier.com DNS (Railway + Resend), Railway variables, allowlist, switching production from HumanHistory.

Out of scope until public launch: the paid Event Registry plan, removing the allowlist, Privacy/Terms pages.

## 7. Understanding, not aggregation (owner decision 2026-12-10)

After launch the owner found the cards no more useful than an aggregator's. The feed now explains each story instead of summarizing it.

**Owner decisions:**
- **Opus 5.5** writes the deep explanations.
- The first version adds **area briefings** and **"what changed" updates**.
- There is no follow-up Q&A yet.

**Pipeline:**
```
ingest ─► triage (Haiku, every story: + why, + next[] consequences)
             ├─► curate (Haiku, per user): headline, bottom_line, for_you, next[], what_changed
             │       └─ picks without a current explainer ─► explain (Opus, once per story, English, shared)
             │                                                  └─► localize (Haiku, per language × style, cached)
             └─► briefing (Opus, per scope topic:<key> | interest:<id>, shared) ─► localize (Haiku, cached)
```

**Cost:**
- Opus runs only for stories somebody is shown and for briefings readers open, so its output is shared and cached.
- `DEEP_DAILY_USD` (default 12) caps the Opus spend per day. Over the cap, the API answers `202 deferred` and cards still work from triage.
- `AI_MONTHLY_BUDGET_USD` rises to 500.

**What changed:** when a story grows enough to be re-explained, the new explainer carries `what_changed`. The next curation writes an update card (`version + 1`, `what_changed` set) for readers who had the story.

**Contracts:** `docs/API.md` (`FeedItem`, `Explainer`, `Briefing`) and `server/internal/store/migrations/00004_explainers.sql`.

**New variables (worker):**

| Variable | Default |
|---|---|
| `EXPLAIN_MODEL` | `claude-opus-5-5` |
| `BRIEFING_MODEL` | `claude-opus-5-5` |
| `LOCALIZE_MODEL` | `claude-haiku-5-5` |
| `DEEP_DAILY_USD` | 12 |
