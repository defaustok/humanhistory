# Glyphier — web

The Next.js front end of Glyphier, a personal AI news feed: landing, email-code sign-in,
onboarding, the feed and settings. It talks to the Go API through its own authenticated proxy.
Next.js 16.5 (App Router, `proxy.ts`), React 19, better-auth (email OTP), Phosphor icons,
NumberFlow. The contract is [`docs/API.md`](../docs/API.md), the plan [`docs/PLAN.md`](../docs/PLAN.md),
and the visual language [`docs/DESIGN.md`](../docs/DESIGN.md).

![Feed, light, 1440×900](docs/screenshots/feed-1440x900-light.png)

## Run it

```bash
pnpm install
cp ../.env.example .env.local   # keep only the web section, then fill BETTER_AUTH_SECRET
pnpm dev                        # http://localhost:3000
```

Sign-in needs Postgres for better-auth's tables, which live in the Go migrations
(`server/internal/store/migrations`, applied with goose). Point `DATABASE_URL` at a migrated database.

**Fixture mode:** with `INTERNAL_API_URL` empty, an in-memory stand-in for the Go API answers
every `/v1` call (`lib/fixture/`). It covers the feed, curation with `refreshing`, counts, events,
the memo, interests and account deletion. It follows the real API's rules: edits clear
`refreshed_at`, the 429 `limit`, and a dislike with no reason is stored as `other`. Without
`RESEND_API_KEY` outside production, sign-in codes print to the server console.

## Environment

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | always | Postgres shared with Go; better-auth reads and writes `users`, `sessions`, `accounts`, `verifications`. |
| `BETTER_AUTH_SECRET` | always | Signs session cookies. 32+ random bytes; never commit it. |
| `BETTER_AUTH_URL` | prod | Public origin (`https://glyphier.com`). On https, cookies get the `__Secure-` prefix. |
| `NEXT_PUBLIC_SITE_URL` | prod | Canonical origin for metadata, sitemap and the trusted-origin list. |
| `INTERNAL_API_URL` | prod | Go API base (e.g. `http://api.railway.internal:8080`). Empty → fixture mode. |
| `ALLOWED_EMAILS` | prod | Invite list: comma-separated addresses, `@domain` for a domain, or `*` for open sign-up (the landing then drops its invite wording). Empty → everyone in dev, **no one** in production. |
| `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS` | prod | Sign-in code delivery; production cannot send codes without them. `EMAIL_FROM_NAME` is optional. |
| `NEXT_PUBLIC_UMAMI_SCRIPT_URL`, `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | optional | Umami; loaded only when both are set. |
| `E2E_DEV_MAILBOX` | tests only | `1` opens `GET /api/dev/last-code` (404 everywhere else, never in production). |
| `FIXTURE_REFRESH_DELAY_MS` | optional | How long a fixture curation takes (default 4000). |

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Develop, build, serve (`next start -H :: -p ${PORT:-3000}`, Railway). |
| `pnpm lint` / `pnpm typecheck` | ESLint / `next typegen && tsc --noEmit`. |
| `pnpm test` | Vitest: proxy, invite gate, fixture backend, feed state, i18n. |
| `pnpm test:e2e` | Playwright on `next start` (run `pnpm build` first): desktop and Pixel 7, axe on every page. Uses the `glyphier_web_e2e` database (`E2E_DATABASE_URL` overrides it). |
| `node e2e/screenshots.mjs [baseURL]` | Re-takes `docs/screenshots/` from a running e2e-style server (375/768/1280 and more, light and dark, EN and RU). |
| `node scripts/icons.mjs` | Renders the PWA and Apple touch icons from the brand mark. |

## How it works

- **Routes:** `/` landing (signed-in users go to `/feed`), `/signin` (`?returnTo=`, `?reauth=1`),
  `/onboarding` (language → country → interests → style with a live preview), `/feed`
  (`?i=<interest id>` or `?i=saved`), `/settings`. `proxy.ts` sends signed-out visitors on the
  app routes to `/signin?returnTo=…`.
- **API hop:** the browser calls `/api/backend/v1/*`. The route checks the origin, resolves the
  better-auth session, strips client headers, adds `X-Session-Token` and streams Go's response
  (`lib/backend-proxy.ts`). `/api/auth/*` is better-auth, with every path except email OTP turned off.
- **Feed** (`components/feed/FeedApp.tsx`): the interest rail (a sidebar at 900px and up,
  a chip bar below 640px), cards with a "for you" line, sources, like, dislike with a reason
  menu, save, and hide with undo. Infinite scroll, read and dwell events batched with
  `sendBeacon`, a tune box. Polling follows the API: the feed head is fetched on focus, and
  every 4s while `refreshing`. Counts every 45s drive the "N new" pill. A 429 `limit` shows a
  quiet "up to date for today" note. Curation shows skeleton cards, never an empty state.
- **PWA:** `app/manifest.ts`, `public/sw.js` (static assets cache-first, the feed network-first with
  an offline copy; auth is never cached). Sign-out and account deletion clear the offline copy.
- **Design:** tokens, light and dark, all in `app/globals.css`. Source Serif 4, Inter and Geist Mono
  (latin + cyrillic). 2px focus rings, 150–300ms motion, `prefers-reduced-motion` respected.

## Deploy notes

- The web service needs `DATABASE_URL` (the same database as Go) as well as the API URL.
- Set `BETTER_AUTH_URL` and `NEXT_PUBLIC_SITE_URL` to the https origin. Secure cookies then follow.
- Keep `ALLOWED_EMAILS` set: empty means closed in production.
- better-auth's rate limit is in memory, which is fine for one instance. Add `secondaryStorage`
  before running more than one.
