# HumanHistory — web

The single page of HumanHistory: a large date, one essay, and the day dial along the bottom.
Next.js 16 (App Router), React 19, GSAP 3.15 (Draggable + Inertia), NumberFlow.
See [`docs/PLAN.md` §12](../docs/PLAN.md) and the API contract in [`docs/API.md`](../docs/API.md).

![Desktop, light](docs/screenshots/desktop-1440x900-light.png)

## Run it

```bash
pnpm install
pnpm dev                     # http://localhost:3000, fixture mode
```

With `INTERNAL_API_URL` unset, the app runs in **fixture mode**: 90 synthetic days ending
yesterday (UTC), built from five placeholder essays. Nothing else is needed.

| Variable | Where | Purpose |
|---|---|---|
| `INTERNAL_API_URL` | server only | Go API base URL (e.g. `http://api.railway.internal:8080`). Unset → fixtures. |
| `REVALIDATE_SECRET` | server only | Bearer secret the worker sends to `POST /api/revalidate`. |
| `NEXT_PUBLIC_SITE_URL` | build | Canonical origin for metadata, sitemap and OG images. |
| `NEXT_PUBLIC_UMAMI_SCRIPT_URL`, `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | build | Umami analytics; loaded only when both are set. Events: `dial_scrub`, `donate_click`. |
| `NEXT_PUBLIC_DONATION_URL` | build | Donation link in the footer (hidden when unset). |

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` / `pnpm build` | Develop / production build. The build never calls the API. |
| `pnpm start` | `next start -H :: -p ${PORT:-3000}` (Railway). |
| `pnpm lint` / `pnpm typecheck` | ESLint / `next typegen && tsc --noEmit`. |
| `pnpm test` | Vitest: date helpers, dial geometry, fixtures, essay parser. |
| `pnpm test:e2e` | Playwright smoke tests against `next start` in fixture mode (run `pnpm build` first). |
| `node e2e/screenshots.mjs [baseURL]` | Re-takes `docs/screenshots/` from a running server and checks the page is still at rest. |

## How it works

- **Routes:** `/` renders the latest day (canonical link to its dated URL). `/[date]` server-renders
  one day; unknown or invalid dates get the not-found page, which keeps the dial.
  `/[date]/opengraph-image`, `sitemap.xml`, `robots.txt`.
- **API routes:** `GET /api/day/[date]` (validated, rate-limited, cached BFF), `GET /api/index`,
  `POST /api/revalidate` (Bearer secret, constant-time compare, body `{"tags": [...]}` with
  `day:<date>`, `index`, `latest`), `GET /api/health`.
- **Caching:** server fetches go through Next's data cache with tags (`lib/api.ts`), and the worker
  invalidates them through `/api/revalidate`. Cache Components is off (see `next.config.ts`).
- **One persistent shell:** the header and dial live in the root layout (`components/Chronicle.tsx`)
  and never remount. Changing day fetches `/api/day/<date>`, crossfades the essay with a small
  offset in the direction of travel, and calls `history.pushState`. Back/Forward follow, direct
  loads server-render, and neighbouring days are prefetched. A static placeholder appears only if
  a fetch takes longer than 150 ms.
- **Dial** (`components/Dial.tsx`, `lib/dial/`): a virtualised fan of exact, pixel-snapped hairline
  ticks (longer for month starts, longer still for years). Drag with inertia that snaps to a whole
  day, wheel/trackpad, touch, click, or keyboard (`role="slider"`: arrows, PageUp/PageDown by month,
  Home/End). It redraws only while it moves. A future months/years zoom only changes the tick unit.
- **Date and numbers:** day and year are NumberFlows in one `NumberFlowGroup`, the significance score
  is a NumberFlow, and the ordinal and month roll with the same timing and direction (`lib/motion.ts`).
- **Motion rules:** transform and opacity only, `expo.out` around 0.35–0.6 s, interruptible, and
  nothing moves at rest. `prefers-reduced-motion` turns transitions into instant swaps or plain fades.
- Light and dark themes follow the system setting.

## Deploy

`railway.json` sets the Railpack builder, `pnpm start`, the `/api/health` healthcheck and the
`web/**` watch path.
