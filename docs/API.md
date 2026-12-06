# API contract (Go `api` service ⇄ Next.js `web`)

The Go API is **private**: reachable only over Railway's private network at `INTERNAL_API_URL` (e.g. `http://api.railway.internal:8080`). Only published days are visible.

## `GET /v1/days/latest`
`200` → `Day` of the most recent published date · `404 {"error":"not_found"}` if nothing is published yet.

## `GET /v1/days/{yyyy-mm-dd}`
`200` → `Day` · `404 {"error":"not_found"}` · `400 {"error":"bad_date"}`.

## `GET /v1/index`
`200` → `{"days":[{"date":"2022-11-30","title":"…"}, …]}`, **ascending** by date, published days only.

## `GET /healthz`
`200 {"ok":true}`.

## `Day`
```json
{
  "date": "2026-12-05",
  "title": "The Weight of Small Agreements",
  "summary": "One sentence.",
  "essay": "Markdown. Paragraphs separated by a blank line. Only *italic* and **bold** inline; no headings, lists, links or images.",
  "tags": ["climate", "elections", "artificial intelligence"],
  "significance": 64,
  "quiet_day": false,
  "published_at": "2026-12-06T03:31:12Z",
  "prev": "2026-12-04",
  "next": null
}
```
`prev`/`next` are the neighbouring **published** dates (or `null`).
Responses carry `ETag` and `Cache-Control: public, max-age=60`.

## Revalidation (worker → web)
`POST {WEB_REVALIDATE_URL}` (the web app's `/api/revalidate`)
Headers: `Authorization: Bearer ${REVALIDATE_SECRET}`, `Content-Type: application/json`
Body: `{"tags":["day:2026-12-05","index","latest"]}` → `200 {"revalidated":["day:2026-12-05","index","latest"]}` · `401` on a bad secret.

## Web environment
| Var | Purpose |
|---|---|
| `INTERNAL_API_URL` | Go API base URL. **If unset, the web app serves built-in fixture data** (local dev, CI, Playwright). |
| `REVALIDATE_SECRET` | shared secret for `/api/revalidate` |
| `NEXT_PUBLIC_SITE_URL` | canonical URL for metadata/OG/sitemap |
| `NEXT_PUBLIC_UMAMI_SCRIPT_URL`, `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | analytics (omitted → no script) |
| `NEXT_PUBLIC_DONATION_URL` | footer donation link (omitted → hidden) |
