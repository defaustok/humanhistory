# HumanHistory — News access research

> The owner asked: are there services or tools on GitHub and Product Hunt that give access to every possible news source for parsing? This document surveys open-source tools, open datasets, commercial news APIs, search and scraping APIs, and licensed-for-AI routes. It judges each one against our needs: **broad, full-text, timestamped world news, reaching back to 2022-11-30, that we may legally feed to Claude and store privately.**
>
> Status: **research v1 (2026-12-10)**. Read-only research; nothing was signed up for and no keyed API was called. **Every URL below was checked on 2026-12-10** unless a line says otherwise. "Not verified" means the page wouldn't load or didn't say. Prices are as published on that date and exclude VAT.

---

## 0. TL;DR

**Short answer to the owner's question:** no service gives "every news source" for free. Paywalled and major Western publishers (NYT, Guardian, Reuters, AP, BBC) can only be reached legally through enterprise licences or the new pay-per-article marketplaces. The good news is that **two things do fit our budget and reach 2022**: one is a free GDELT dataset we aren't using yet, and the other is one paid API whose terms explicitly allow AI processing and indefinite storage.

**What we have and what's missing.** Wikipedia Current Events already gives us a curated list of events with citations, and Wikipedia revisions add encyclopedic context. GDELT and pageviews give us volume and attention. What the essays lack is (a) **contemporaneous reporting**: on-the-day quotes, numbers and uncertainty, in the outlets' own words; (b) **non-Anglophone perspective**, because Current Events is English and Western-weighted; and (c) **reliable full text for the backfill**, since Tier 3 publisher text is patchy for 2022–2023 and Wayback is slow and thinning (§3.4). The recommendations below are ranked by how much of that gap each one closes per dollar.

| Rank | Addition | Cost | What it adds | Effect on essay quality |
|---|---|---|---|---|
| **1** | **GDELT Article List (GAL)** + GKG page titles + Global Quotation Graph (§3.1) | **$0** | A headline, one-line description, outlet, language and first-seen time for every article GDELT monitors, **from 2020-01-01**, in per-minute files. GQG adds quoted statements with about 100 characters of context either side. | **Medium.** Turns GDELT from counts into readable worldwide headlines, so triage and clustering see the non-English world and the stories Current Events missed. Not full text. Fits the existing GDELT adapter. |
| **2** | **NewsAPI.ai / Event Registry** (§4.1) | **Backfill: one month at ~$250–700** (depends on articles per day). **Live: $90/mo** (5K plan), or skip live and keep the free stack. | **Full text** from 150,000+ publishers in 50+ languages, **archive since 2014** on every paid plan, `dateTimePub` on each article. Terms (Oct 2026) **explicitly allow AI processing and storage with no retention period**; no attribution needed. | **High.** The only clean, affordable way to put real reporting from many outlets and countries into every backfill dossier. |
| **3** | **TollBit** pay-per-article (§6.1), as an experiment | Publisher-set; docs' examples are **$0.005–0.01 per article**. About **$3–6/mo** live and **$150–300** for the backfill at ~20 articles/day. | **Licensed** full text from participating publishers. Third parties report AP, Time, Forbes and USA Today among them; there's no official list. | **High for the top 10–20 stories of each day**, if the in-portal licence allows private storage (not verified). This is the only legitimate route to wire-service text we found that a small project can sign up for. It needs the owner to open an account. |
| **4** | **GNews** Essential (§4.2), as a cheaper alternative to #2, not an addition | **€49.99/mo** (€39.99 billed yearly). The backfill fits in about one month of quota. | **Full text** on paid plans, **since 2020**. Top headlines ranked by Google News in 9 categories, with `from`/`to` date-times. 80,000+ sources, 41 languages. | **Medium–high** at a quarter of #2's live price. Two risks: §7 bans "systematically downloading and storing all or substantial portions" (needs written confirmation), and it's not verified that 2022 articles keep full `content`. |
| **5** | **Media Cloud** (§3.2) | **$0** (free account; 4,000 requests/week) | Story metadata (title, URL, source, language, date-only `publish_date`, datetime `indexed_date`) from 60,000+ sources, with 1,931 curated collections that include national collections. **No full text.** | **Low–medium.** Lets us pull a country-balanced candidate list per day. Overlaps with GAL; its terms favour academic, nonprofit and journalistic research. |

**Suggested path:**
1. **Now, free:** add GAL, GKG titles and GQG to the GDELT adapter.
2. **Owner decision:** buy **one** paid full-text API.
   - Event Registry is preferred: the strongest terms and the deepest archive.
   - GNews is the budget choice.
   - The cheapest useful combination: Event Registry for **one backfill month**, then drop back to the free stack (or GNews) for live days.
3. **Optional:** open a TollBit developer account to read its licence, then pilot it on the top stories of a few days.

**Surprises worth knowing:**
- **The GDELT Article List** is free, keyless and covers our whole window back to 2020 ([GDELT blog](https://blog.gdeltproject.org/announcing-the-gdelt-article-list-rss-feed/)). We use GDELT already and were missing it.
- **INFINI-NEWS** on Hugging Face is the entire CC-NEWS crawl, Aug 2016 to Apr 2026, with text already extracted by trafilatura: 1.37 B articles from 135k hostnames ([card](https://huggingface.co/datasets/ruggsea/infini-news-corpus)). Dec 2022 is 21.1 GB of parquet against about 22 GB per day of raw WARC. But the text is redistributed "on the legal basis of research exceptions", so using it needs an owner decision (§7, O-N3).
- **Several cheap APIs forbid exactly our use:**
  - World News API has full text from Jan 2022 for $39/mo, but bans storing anything beyond a 1-hour cache.
  - Currents says "AI summaries… need separate terms".
  - AskNews counts any public model output as Commercial Use, which needs an Enterprise licence.
  - Brave's standard plan bans building "a database of Search Results".
- **Bing Search APIs, including News, were retired on 2025-08-11.** Their replacement doesn't return raw content and bans storing output ([Microsoft](https://learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement)).
- **news-please was archived on 2026-10-15** ([repo](https://github.com/fhamborg/news-please)).
- **GDELT appears to have a gap from about 2025-06-15 to 2025-07-01**, based on spot checks of the Events and GAL files. That affects our current stack (§3.1).

---

## 1. How the options were judged

| Criterion | Why it matters for us |
|---|---|
| **Full text** | The writer needs reporting, not headlines. Snippet-only APIs add little beyond GDELT. |
| **Reaches 2022-11-30** | The backfill is ~1,470 days. A rolling "last 5 years" window loses 2022-11-30 around Nov 2027. |
| **Timestamps and date-range queries** | Hindsight guard: for day D, only material published before D+1 12:00 UTC. A timestamp for when the vendor first collected an article is better than a parsed publication date. |
| **Terms on AI processing, storage and caching** | Text goes to Claude and is kept privately in Postgres (dossier snapshots, §4 of PLAN). "No storage" or "1-hour cache" clauses break our design. |
| **Price** | AI budget is ≤ $300/mo, with ~$0.45/day currently spent; no data budget yet. Usage model: ~1 heavy batch per day (a few hundred articles) plus a one-off backfill of ~1,470 days at the same volume. |
| **Go** | The backend is Go. Plain REST is fine; an official Go SDK is a bonus. |

A caveat applies to **every** vendor. An archive usually stores the latest version of an article it saw, which may be an edit made after D+1. Where a vendor exposes an update or collection timestamp, we use it. For the essays this matters less than it sounds, because the writer gets the day's whole dossier, not a single article.

---

## 2. Comparison table

✅ yes · ⚠ partly or with conditions · ❌ no · ? not verified

| Option | Type | Coverage (vendor claim) | Full text | Reaches 2022-11-30 | Timestamps / date filter | Realistic price for us | AI + storage terms | Verdict |
|---|---|---|---|---|---|---|---|---|
| **GDELT GAL / GKG / GQG** | Open data | Everything GDELT monitors, worldwide | ❌ headline + description; GQG quote snippets | ✅ from 2020 | ✅ per-minute files; first-seen time | $0 | ✅ GDELT allows commercial use with citation (PLAN §5.1) | **Adopt** |
| **Media Cloud** | Open research platform | 60k+ sources, 1,931 collections, ~20 languages | ❌ (text searchable, not downloadable) | ⚠ likely (re-ingested 2025; completeness per country not verified) | ⚠ `publish_date` is date only; `indexed_date` datetime | $0, 4,000 req/week | ⚠ research-oriented; no AI clause; publisher rights retained | Optional |
| **INFINI-NEWS** (CC-NEWS extracted) | Open dataset | 135k hostnames | ✅ | ✅ Aug 2016 – Apr 2026 | ✅ WARC dates per shard | $0 (bandwidth) | ⚠ text under publisher copyright, shared under "research exceptions" | Owner decision |
| **Wayback CDX of RSS feeds** | Open archive | Any feed IA captured | ❌ feed items | ✅ (~14 captures/day for big feeds, with gaps) | ✅ capture timestamps | $0 | ⚠ the feed publisher's terms still apply | Niche |
| **Kagi Kite feed list** | Curated feed list | 10,957 feeds, 225 categories incl. dozens of countries | ❌ (RSS) | ❌ live only | RSS dates | $0 | ⚠ list is CC BY-NC 4.0 | Live-only option |
| **NewsAPI.ai / Event Registry** | News API | 150k+ publishers, 50+ languages | ✅ all plans | ✅ since 2014, every paid plan | ✅ `dateTimePub`; date-only filters | $90/mo live; ~$250–700 backfill | ✅ AI allowed if provider doesn't train; no retention limit; no attribution | **Recommended** |
| **GNews** | News API | 80k+ sources, 41 languages, 71 countries | ✅ paid | ✅ since 2020 | ✅ ISO date-time `from`/`to` | €49.99/mo | ⚠ no AI clause; bans storing "substantial portions" | Budget choice |
| **Webz.io** | News API | 350k sources, 170+ languages | ✅ | ⚠ archive "last 5 years" (rolling) | ✅ `published`, `crawled` | ~$45–55/mo live; archive price not published | ✅ RAG/inference allowed; delete within 30 days after termination | Live-only candidate |
| **Perigon** | News API | 240k sources, 25+ languages | ⚠ likely, per-plan not confirmed | ⚠ only Growth ($875/mo) | ✅ index-time filter (`addDateTo`) | $225–875/mo | ? silent on AI | Too expensive |
| **NewsData.io** | News API | 100k+ sources, 206 countries, 90+ languages | ✅ paid | ⚠ only Corporate ($1,299.99/mo) | ✅ `pubDate`, `fetched_at` | $199.99/mo live | ⚠ attribution required | Too expensive for backfill |
| **World News API** | News API | ~11k sources, 190 countries | ✅ | ✅ since Jan 2022 | ✅ | $39/mo | ❌ no storage beyond 1-hour cache; delete all on exit | Blocked by terms |
| **NewsAPI.org** | News API | 150k sources | ❌ 200 characters | ⚠ "5 years" (rolling) | ✅ | $449/mo | ? silent on AI | Ruled out |
| **Newscatcher** | News API | "every language" | ❌ snippets | ⚠ Enterprise only | ✅ | Enterprise | ⚠ | Ruled out |
| **Diffbot** | Web knowledge graph | Whole web | ✅ | ? "2+ years" archive | ⚠ last-crawl time | ~$10k backfill | ? | Ruled out |
| **Mediastack / TheNewsAPI** | News APIs | 7.5k / 40k sources | ❌ | ? | ⚠ | $19–100/mo | ⚠ | Ruled out |
| **Currents / AskNews / APITube** | News APIs | various | ⚠ | ❌ ≤ 1 year / from 2023 / 365 days | ✅ | $8–1,000/mo | ❌ Currents and AskNews restrict our use | Ruled out |
| **Tavily** | Search API | Web, `topic=news` | ✅ `raw_content` | ? depth undocumented | ⚠ estimated dates | ~$100/mo | ✅ long-term storage explicitly allowed | Live-only; not needed (we have Claude web_search) |
| **Exa** | Search API | Web | ✅ `contents.text` | ? undocumented | ⚠ estimated dates | ~$45–150/mo | ❌ ToS bars copying except cache, unless permitted in writing | Not now |
| **Brave Search API** | Search API | Web + news | ❌ snippets | ? | ✅ custom `freshness` range | $5 / 1k | ❌ no storage except "transient" (custom plan for storage) | Ruled out |
| **SerpApi Google News** | SERP scraper | Google News | ❌ | ⚠ no absolute date param | ✅ `iso_date` | $150/mo | ⚠ Google lawsuit pending | Ruled out |
| **Firecrawl / Apify / Bright Data SERP** | Search + scrape | Google News via SERP | ⚠ via scrape | ⚠ custom date range (Firecrawl `tbs cdr`) | ⚠ relative dates | $14–135/mo | ⚠ all target-site risk on us | URL finder only, if ever |
| **Jina Reader / Zyte** | Extraction | n/a | ✅ | n/a (fetch only) | ⚠ | $1–21/mo | ⚠ risk on us | go-trafilatura already covers this |
| **Bright Data Archive API** | Web archive | ~624B cached pages | ✅ HTML | ? depth not stated | ✅ by date | $1 / 1k pages | ⚠ | Wayback alternative; ask depth |
| **TollBit** | Licensing marketplace | 7,000+ publishers (CEO, Mar 2026) | ✅ licensed | ⚠ any URL the publisher allows; no archive search | ✅ `published`, `modified`; search has no date filter | ~$0.005–0.01 per article | ⚠ "single use"; storage unclear; no training | **Pilot** |
| **Cloudflare pay per crawl / Microsoft PCM** | Licensing marketplaces | n/a | ✅ | n/a | n/a | n/a | n/a | Closed beta / pilot |
| **Factiva / Nexis Data+** | Enterprise archives | 8,000+ / 23,000+ GenAI-licensed sources | ✅ | ✅ decades | ✅ | Quote only (enterprise) | ✅ GenAI-licensed | Out of reach; one sales email at most |
| **ProQuest TDM Studio** | Academic archive | large | ⚠ stays in workbench | ✅ | ✅ | Institutional | ❌ no commercial use; research only | Ruled out |

---

## 3. Open data and open source

### 3.1 GDELT: what we're not using yet

**GDELT Article List (GAL)** ([announcement, 2021-12-06](https://blog.gdeltproject.org/announcing-the-gdelt-article-list-rss-feed/)):
- **Fields:** one JSON line per article, with `date`, `url`, `domain`, `outletName`, `title`, `image`, `desc`, `lang` (CLD2) and `author`.
  - `date` is the publication time when GDELT found one (only ~30% of articles have it), otherwise the time GDELT first saw the article.
- **Files:** a new file every minute at `https://data.gdeltproject.org/gdeltv3/gal/YYYYMMDDHHMMSS.gal.json.gz`. Files cluster just after each quarter hour, so the adapter should list files rather than guess their names.
  - The first file is 2020-01-01 00:01 UTC.
  - Also in BigQuery as `gdelt-bq.gdeltv2.gal`.
  - The backfile has many duplicates.
- **Spot checks** (files for 2022-12-01, 2023, 2024, 2025 and 2026-12-09):
  - Each file's `Last-Modified` header is about 2 minutes after the timestamp in its name. That makes it a reliable "seen by" time for the hindsight guard.
  - A 2022 file had 1,009 records, 93% of them with a `desc`.
  - Volume is about 6–8 MB of gzip per hour, so ~150–200 MB per day and roughly 250 GB for the whole backfill. Stream it; don't store it.
- **Precedent:** GDELT itself fed a full day of GAL titles and descriptions to Gemini ([GDELT blog](https://blog.gdeltproject.org/using-gemini-2-5-as-a-persona-based-news-recommender-service-summarizing-trends-from-a-day-of-global-tariff-trade-war-news/)).
- **Terms:** GAL's page states no separate licence. GDELT's general terms, which allow commercial use with a citation, are what PLAN §5.1 already relies on.

**Other GDELT datasets:**

| Dataset | What it gives | Depth | Notes |
|---|---|---|---|
| **GKG 2.1** raw files | Article URL (`DocumentIdentifier`), timestamp, themes, entities. Since 2019-09-22 the Extras field carries `<PAGE_TITLE>` ([blog](https://blog.gdeltproject.org/?p=7791)). | 2015→ | ~5 MB zipped per 15 minutes (2022 and 2026 checked). A cheap addition next to Events/Mentions. |
| **Global Quotation Graph (GQG)** | Quoted statements with up to 100 characters of context on each side, plus URL, title and date ([blog](https://blog.gdeltproject.org/?p=10309)) | 2020→ | A 2022-12-01 file had 522 articles. These are real text snippets: useful "voices of the day". |
| **Web News NGrams 3.0** | Every word with ~7 words of context, plus URL ([announcement](https://blog.gdeltproject.org/announcing-the-new-web-news-ngrams-3-0-dataset/)) | 2020→ | 54 TB backfile ([blog](https://blog.gdeltproject.org/?p=15146)). Could roughly rebuild article text, but heavy and legally grey. **Skip.** |
| **Global Frontpage Graph** | Homepage link text, hourly ([schema](https://blog.gdeltproject.org/?p=4561)) | 2018→2025 | Files were populated at 2025-01-15, but 2026 files are 45-byte empties. **Treat it as dead.** |
| **BigQuery** | All of the above as tables (`gkg_partitioned`, `gal`, `gqg`, `webngrams`, …); first 1 TiB of queries per month free, then $6.25/TiB ([pricing](https://cloud.google.com/bigquery/pricing)); partition filters cut scans ([blog](https://blog.gdeltproject.org/announcing-partitioned-gdelt-bigquery-tables/)) | 2015→ | The raw files are free to download, so BigQuery is only worth it for ad-hoc cross-day queries. |
| **gdeltdoc** (Python) | Wrapper for the DOC API ([repo](https://github.com/alex9smith/gdelt-doc-api), 234★, MIT, v1.12.0 2025-04) | 3 months | No help for the backfill. No Go GDELT library is worth using (the top GitHub results have 0–1★). |

**Gap warning:** the research spot checks found **Events export and GAL files missing at 12:15 UTC on every day checked from 2025-06-15 through 2025-07-01**. These were spot checks, not a full listing. Phase 1 should list that range properly, and if the gap is real, mark those days "thin GDELT" in the dossier.

### 3.2 Media Cloud

| | |
|---|---|
| **What** | An open-source, open-data news research platform ([Northeastern project page](https://dataculture.northeastern.edu/projects/media-cloud.html)). Search at [search.mediacloud.org](https://search.mediacloud.org/). |
| **Coverage** | "Over 2 billion stories" in the Online News Archive; Media Directory "60,000+ global sources" ([Northeastern project page](https://dataculture.northeastern.edu/projects/media-cloud.html)). A Dec 2025 paper counts **1,931 curated collections** ([ICWSM, "Media Cloud 2.0"](https://ojs.aaai.org/index.php/ICWSM/article/view/42778); its full text was bot-blocked, so the figure comes from search snippets). Search supports "approximately 20 different languages" ([FAQ](https://mediacloud.org/documentation/faqs)). |
| **Collection** | Mostly RSS, supplemented by sitemaps. "We only have data for a source from the time we started scraping its RSS feeds" ([FAQ](https://mediacloud.org/documentation/faqs)). |
| **History** | The old system had incomplete data from 2021-09-15 to 2022-05-05 ([Nov 2022 update](https://www.mediacloud.org/blog/media-cloud-tools-update-for-november-2022)), before our window. The new Search tool replaced Explorer on 2023-01-01, with a backfill of "10 years of content" planned ([Dec 2022 update](https://mediacloud.org/blog/media-cloud-tools-update-for-2023-new-search-interface)). The 2.0 paper reports the re-ingestion was completed in Sept 2025 (search snippet; paper not loadable). **Not verified:** how complete 2022-12 → 2023 coverage is per country. |
| **Full text** | **No.** "Due to copyright restrictions we cannot release the actual text of a story" ([FAQ](https://mediacloud.org/documentation/faqs)). The `text` field "is not available for download due to copyright restrictions" ([story guide](https://www.mediacloud.org/documentation/story-guide)). The client's own code says full-text sampling is "STILL UNSUPPORTED: admins can query full text" ([api.py](https://github.com/mediacloud/api-client/blob/main/mediacloud/api.py)). |
| **Timestamps** | `publish_date` is **date only**: "This does not include time because few published articles do." `indexed_date` is the datetime it was "captured and processed" ([story guide](https://www.mediacloud.org/documentation/story-guide)). For the guard we'd use `indexed_date < D+1 12:00`. |
| **API** | REST at `https://search.mediacloud.org/api/`, token auth. `search/story-list` takes a query, `start_date`/`end_date`, `collection_ids` and `source_ids`, and pages with a token ([api.py](https://github.com/mediacloud/api-client/blob/main/mediacloud/api.py)). There are also count, word, language and source endpoints. |
| **Limits** | Default **4,000 requests per week**; some endpoints are limited to 2 per minute. "Paid service plans are possible on a case-by-case basis" ([FAQ](https://mediacloud.org/documentation/faqs)). |
| **Price** | Free account (the FAQ doesn't state a price explicitly). |
| **Terms** (effective 2023-05-16, [terms](https://mediacloud.org/legal/media-cloud-terms-of-use)) | §2.1: "designed for and is best fitted to academic, nonprofit, and journalistic research… not designed for use as a commercial tool". §2.3: "MEDIA CLOUD CANNOT AND DOES NOT GIVE YOU PERMISSION TO USE… ANY THIRD-PARTY CONTENT". §2.4: no exceeding API limits and no multiple accounts. **No AI clause.** |
| **Client** | Python only: [mediacloud/api-client](https://github.com/mediacloud/api-client), 90★, Apache-2.0 (the README badge says MIT), v5.2.0 on PyPI 2026-10-06. For Go, plain REST. |
| **For us** | A free, country-balanced **candidate URL list** per day ("top sources in country X" collections), which we'd then fetch under our Tier 3 policy. Overlaps with GAL, which needs no account. Worth asking whether a donation-funded project fits "nonprofit" use (O-N5). |

### 3.3 Crawlers and extractors

Stars and dates come from the GitHub API and repo pages on 2026-12-10.

| Project | ★ | Last release / push | Licence | Status | Relevance |
|---|---|---|---|---|---|
| [go-trafilatura](https://github.com/markusmobius/go-trafilatura) | 157 | v2.2.6, 2026-09-29 | Apache-2.0 | Active | **Already used. Keep it.** |
| [go-htmldate](https://github.com/markusmobius/go-htmldate) | 11 | 2026-09 | Apache-2.0 | Active | Go port of htmldate: finds publication dates in HTML. **Useful for the hindsight guard** on Tier 3 pages. |
| [go-domdistiller](https://github.com/markusmobius/go-domdistiller) | 75 | — | MIT | Maintained | Alternative extractor; not needed. |
| [go-readability (Readeck fork)](https://codeberg.org/readeck/go-readability) | 20 | v2.1.2, 2026-06-18 | MIT (from the original; not re-checked) | Active | Already our fallback. The go-shiori original is archived ([repo](https://github.com/go-shiori/go-readability)). |
| [trafilatura](https://github.com/adbar/trafilatura) | 7.3k | v2.4.0, 2026-11-23 | Apache-2.0 | Active | The reference implementation; INFINI-NEWS used it. |
| [fundus](https://github.com/flairNLP/fundus) | 481 | v0.5.7, 2026-08-03 (push 2026-12-03) | MIT | Active | Hand-written parsers for **181 publishers in 41 countries** ([list](https://github.com/flairNLP/fundus/blob/master/docs/supported_publishers.md); DE 52, US 20, UK 15). `CCNewsCrawler(start, end, *publishers)` filters CC-NEWS by publisher, but streams every WARC in the range ([crawler.py](https://github.com/flairNLP/fundus/blob/master/src/fundus/scraping/crawler.py)), so it saves no bandwidth. Python. |
| [newspaper4k](https://github.com/AndyTheFactory/newspaper4k) | 1.2k | 0.9.6.1, 2026-11-01 | MIT | Active | Python fallback; not needed. |
| [news-please](https://github.com/fhamborg/news-please) | 2.5k | 1.6.16 (PyPI, 2025-09-21) | Apache-2.0 | **Archived 2026-10-15** (repo banner) | Avoid. |
| [newspaper3k](https://github.com/codelucas/newspaper) | 15.2k | 0.2.8, 2018-09-28 ([PyPI](https://pypi.org/project/newspaper3k/)) | MIT | Dead | Avoid. |
| [colly](https://github.com/gocolly/colly) | 25.6k | — | Apache-2.0 | Active | General Go crawling framework; our own fetcher already covers this. |
| [gofeed](https://github.com/mmcdole/gofeed) | 2.9k | — | MIT | Active | Go RSS/Atom parser, if we add feeds (§3.4). |
| [commoncrawl/news-crawl](https://github.com/commoncrawl/news-crawl) | 382 | — | Apache-2.0 | Active | The StormCrawler setup that produces CC-NEWS. Reference only. |

There's no mature Go-native *news* crawler. [GoOse](https://github.com/advancedlogic/GoOse) (453★, last push 2025-08) and [samvad-news-harvester](https://github.com/samvad-hq/samvad-news-harvester) (13★) are small. Our own fetcher plus go-trafilatura is already the right shape.

### 3.4 Feeds and feed lists

RSS gives only **current** items, so it can't backfill 2022. It's a live-coverage tool only.

| Project | Size | Licence | Notes |
|---|---|---|---|
| [RSSHub](https://github.com/DIYgod/RSSHub) (47.6k★, AGPL-3.0, daily releases, v2026.12.10) | 2,106 namespaces, 4,102 routes ([routes.json](https://raw.githubusercontent.com/DIYgod/RSSHub/gh-pages/build/routes.json)); only 226 tagged traditional media, and the list leans Chinese | AGPL | It scrapes each site, so every site's terms pass to us. No history. **Low value.** |
| [Kagi Kite](https://github.com/kagisearch/kite-public) (1.1k★, pushed 2026-12-07) | `kite_feeds.json`: **10,957 unique feeds in 225 categories** (209 topic, 12 region, 4 city; dozens of the topics are countries, e.g. Albania, DR Congo, Myanmar). Kagi says it uses RSS only and updates once a day at 12:00 UTC | Code MIT. `kite.json` and the files it references are **CC BY-NC 4.0**, and commercial use means contacting Kagi. The licence of `kite_feeds.json` itself is unclear. | **The best curated world feed list for live coverage.** Using it needs a decision on whether a donation-funded site is "non-commercial". |
| [plenaryapp/awesome-rss-feeds](https://github.com/plenaryapp/awesome-rss-feeds) (2.9k★, last commit 2026-10-05) | OPML for 25 countries | CC0 | Small but freely usable. |
| [mhus/hrafnagud-catalog-rss](https://github.com/mhus/hrafnagud-catalog-rss) (0★) | Claims OPML for 196 countries | Apache-2.0 | Not vetted. |
| FreshRSS ([16.8k★](https://github.com/FreshRSS/FreshRSS)), Miniflux ([10.0k★](https://github.com/miniflux/v2)) | Readers | AGPL / Apache | Not sources. |

**Feed history:**
- **Inoreader:** the `ot` parameter reaches back about a month and needs Pro or app approval ([docs](https://us.inoreader.com/developers/stream-contents)).
- **Feedly:** `newerThan` is limited to 31 days (a Feedly engineer, 2022 [thread](https://groups.google.com/g/feedly-cloud/c/7qrrmpRmNI0)).
- **Wayback CDX** is the only free, keyless feed archive. The research found ~14 captures per day of the BBC World, NYT World and Al Jazeera feeds on 2022-12-01, 2023-12-01 and 2025-06-01, with gaps: NYT had 0 captures on 2025-10-01. A Wayback copy doesn't change the feed publisher's terms; we've already ruled out BBC RSS on its terms.
- **Wayback is thinning.** Nieman Lab found Wayback homepage snapshots **fell 87% between May and Oct 2025**; IA says article captures were unaffected ([Nieman Lab](https://www.niemanlab.org/2025/10/the-wayback-machines-snapshots-of-news-homepages-plummet-after-a-breakdown-in-archiving-projects/)). Over 340 US local outlets now limit IA's access ([Nieman Lab, 2026-05](https://www.niemanlab.org/2026/05/more-than-340-local-news-outlets-are-limiting-the-internet-archives-access-to-their-journalism/)).

### 3.5 Common Crawl CC-NEWS tooling

- **There's no official CC-NEWS index.** The [CC-NEWS page](https://data.commoncrawl.org/crawl-data/CC-NEWS/index.html) offers only monthly `warc.paths.gz` lists: 2023 is 8,318 files / 8.10 TiB, and 2025 is 5,988 files / 5.84 TiB. The columnar and URL indexes cover CC-MAIN only ([URL index](https://commoncrawl.org/blog/common-crawl-url-index)). So there's no byte-range shortcut to "only these domains".
- **INFINI-NEWS** ([card](https://huggingface.co/datasets/ruggsea/infini-news-corpus)) is effectively the missing index:
  - **Size:** 1,372,589,195 articles from 135,144 hostnames, covering **Aug 2016 – Apr 2026**. Text extracted with trafilatura; languages tagged with GlotLID; IPTC topics.
  - **Layout:** `data/year=YYYY/month=MM/part-*.parquet`, 49,748 shards. Each shard is one CC-NEWS WARC (about 51 minutes of crawl), and the shard footer records `warc_filename` and `warc_date`.
  - **Reading only what we need:** Dec 2022 is 678 shards / 21.1 GB. Within a shard the `text` column is 25 of 33 MB, and hostname, title and URL together are about 3 MB. Column-only HTTP range reads work (tested with DuckDB). Hostnames aren't sorted, so a hostname filter can't skip row groups.
  - **Licence:** derived columns are CC-BY-4.0, but articles "remain subject to the original publishers' copyright". Redistribution is on the basis of "research exceptions recognised in most jurisdictions". Publishers can ask for removal.
  - **Coverage of big outlets:** in one Dec 2022 shard, AP had 390 articles, bbc.com 77, Washington Post 23, Guardian 16 and Reuters 5. **One Dec 2025 shard had none of these** (Times of India and Al Jazeera remain). That's a single-shard spot check, but it matches PLAN §5.1's CCBot finding.
  - **For us:** cheap full text for Tier-3-eligible domains for most of the backfill, which would cut the slow Wayback step. It ends Apr 2026 and doesn't help live days. **Needs an owner decision** (O-N3).
- [stanford-oval/ccnews](https://huggingface.co/datasets/stanford-oval/ccnews): 2016 – Jun 2024, 967 GB of parquet, licence defers to Common Crawl; schema undocumented; last updated 2024-08. A partial fallback.
- `intfloat/multilingual_cc_news` (updated 2023-04) and `vblagoje/cc_news` (2017–2019) don't cover our window.

### 3.6 Other open datasets from 2022-12 on

| Dataset | Range | Licence | Verdict |
|---|---|---|---|
| [common-pile/news](https://huggingface.co/datasets/common-pile/news) | Snapshot 2024-05; articles back to Dec 2021; 172k articles from 17 CC BY / BY-SA sites (Global Voices, Meduza, 360info, SciDev, …) | Per-document CC | **The only genuinely AI-friendly news text we found**, but small and niche. Its live source is [opennewswire](https://feed.opennewswire.org/), a feed of CC-licensed news. That's a possible free, clean addition for live days. |
| [RealTimeData/bbc_news_alltime](https://huggingface.co/datasets/RealTimeData/bbc_news_alltime) | 2017-01 – 2025-06, monthly BBC scrapes | None stated; BBC copyright | No (BBC terms, stale). |
| [Webz.io free-news-datasets](https://github.com/Webhose/free-news-datasets) | Weekly ~1,000 articles from 2024-01 | Limited licence for "innovation, education and research" ([terms](https://github.com/Webhose/free-news-datasets/blob/master/tou.MD)) | No. |
| [All The News 2.0](https://components.one/datasets/all-the-news-2-news-articles-dataset) | 2016 – 2020-04 | — | Out of range. |
| Wikinews dumps | Read-only since 2026-05-04 ([wikimedia-l](https://lists.wikimedia.org/hyperkitty/list/wikimedia-l%40lists.wikimedia.org/thread/XOP5OXEYO2XLQJNGFJHCYOPJT5LPTF7P/)) | CC BY (version not re-checked) | Tiny volume. |

---

## 4. Commercial news APIs

Discovery came from Product Hunt and web search. Product Hunt turned up **no new 2024–26 news API with a full-text archive** beyond those below. Every fact here is from the vendor's own pages.

### 4.1 NewsAPI.ai / Event Registry: recommended

- **Pages:** [plans](https://newsapi.ai/plans), [terms](https://newsapi.ai/terms), [docs](https://newsapi.ai/documentation?tab=introduction), [searchArticles](https://newsapi.ai/documentation?tab=searchArticles).
- **Coverage:** 150,000+ publishers, 50+ languages, 1M+ articles per day ([home](https://newsapi.ai/)). No country count is given.
- **Full text:** on every plan, including the free one. "Every response carries the full article text." The plans page lists "Title, body, URL, publication date, authors".
- **History:** historical data **since 2014 from the 5K plan up**. The free plan has only the last 30 days.
- **Timestamps:**
  - Results carry `dateTimePub`, `dateTime` and `date`.
  - `dateStart`/`dateEnd` are **dates only**, so we apply the D+1 12:00 cutoff ourselves on `dateTimePub`.
  - Up to 100 articles per call.
- **Price** ([plans](https://newsapi.ai/plans)):

  | Plan | Price | Tokens |
  |---|---|---|
  | 5K | $90/mo | 5,000 |
  | 10K | $150/mo | 10,000 |
  | 20K | $220/mo | 20,000 |
  | 50K | $400/mo | 50,000 |
  | 100K | $700/mo | 100,000 |

  - **Token costs:** a search of recent data costs 1 token. An article search of the archive costs "5 tokens for every year the search covers".
  - Unused tokens don't roll over. Overage is $0.015 per token and is blocked by default.
  - An academic discount is available on inquiry. Free: 2,000 tokens, one time.
- **Cost for us.** Assumption: a one-day archive search costs 5 tokens.

  | Articles per day | Calls per day | Backfill tokens | Cheapest way to buy it |
  |---|---|---|---|
  | 300 | 3 | ~22,050 | 20K plan + ~2k overage ≈ **$250**, or 50K plan **$400** for headroom |
  | 1,000 | 10 | ~73,500 | 100K plan, **$700** for one month |

  - **Live:** ~300 tokens/mo, but the 5K plan ($90) is the floor. At that price live could fetch far more, up to ~160 calls/day.
- **Terms** (updated 2026-10-07, [terms](https://newsapi.ai/terms)):
  - §5: you may "Process the data with your own software and with artificial intelligence systems… including third-party providers that process the data on your behalf… provided that such providers do not retain the data to train their own models".
    - Claude API satisfies this: "By default, we will not use your inputs or outputs from our commercial products… to train our models" ([Anthropic](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)).
  - §5, storage: "Store the data you retrieve in your own systems. These Terms set no retention period."
  - §5, attribution: "Attribution to Event Registry is not required."
  - §6: no redistributing data "as such". Display is limited to "headlines, short excerpts, source names, publication dates… subject to the rights of the original content owners". We display nothing, so this is fine.
  - §3: the free plan is "solely for evaluation and testing". Fine for a quality test on recent days.
  - **Note:** Event Registry licenses its *service*, not the publishers' copyright ("subject to the rights of the original content owners"). For consistency with decision O-8, we'd apply `sources/policy.yaml`'s deny-list to vendor results too (O-N2).
- **Limits:** at most 5 simultaneous requests (HTTP 429 beyond).
- **Go:** no SDK (Python and Node only). Plain REST with an OpenAPI YAML.
- **Verdict:** **best fit.** Full text, archive since 2014, AI processing and storage explicitly allowed, and published self-serve prices.

### 4.2 GNews: budget choice

- **Pages:** [pricing](https://gnews.io/pricing), [docs](https://docs.gnews.io/), [OpenAPI](https://docs.gnews.io/openapi.yaml), [terms](https://gnews.io/terms) (updated 2026-10-18).
- **Coverage:** "80,000+ sources in 41 languages and 71 countries" (docs).
- **Full text:** yes on paid plans. Free cuts content to 250 characters.
- **History and timestamps:**
  - **"Historical data since 2020" on every paid plan** ([pricing](https://gnews.io/pricing)). Free has 30 days with a 12-hour delay.
  - `from`/`to` take ISO 8601 date-times on Search and Top Headlines. `publishedAt` is UTC.
  - Top Headlines ranks by Google News in 9 categories. A request outside your plan's range returns nothing rather than an error. Pagination stops at 1,000 articles.
  - **Not verified:** whether old articles keep full `content`, and whether Top Headlines for a past day reflect that day's ranking.
- **Price** ([pricing](https://gnews.io/pricing)):

  | Plan | Price | Requests/day | Articles/request |
  |---|---|---|---|
  | Essential | €49.99/mo (€39.99 billed yearly) | 1,000 | 25 |
  | Business | €99.99/mo | 5,000 | 50 |
  | Enterprise | €249.99/mo | 25,000 | 100 |

  - **Backfill:** ~20 requests/day × 1,470 days ≈ 29,400 requests, about one month of Essential quota.
- **Terms** ([terms](https://gnews.io/terms)):
  - §3.1: commercial use "only while you hold an active paid subscription".
  - §3.3: you may keep data retrieved while paid. Attribution is "appreciated but not required".
  - §7: "Reasonable caching of API responses for application performance is permitted", **but** you may not use the API "To create a database by systematically downloading and storing all or substantial portions of API content".
  - **No AI clause.**
- **Limits:** 1 request/s on Free, 10 on paid (docs). Daily quota resets at 00:00 UTC.
- **Go:** no SDK. REST.
- **Verdict:** cheap full text back to 2020, and the Google News ranking is a useful editorial signal. Before relying on it, get written confirmation that a private per-day archive of a few hundred articles is not "substantial portions" (O-N4).

### 4.3 Webz.io

- **Pages:** [pricing](https://webz.io/pricing), [News API](https://webz.io/products/news-api), [ToS](https://webz.io/tos/) (revised 2026-11-17), [archive limits](https://docs.webz.io/docs/webz/archive-limits), [time range](https://docs.webz.io/markdown/webz/news-blogs-forums-time-range).
- **Coverage:** 350K+ sources (the same page also says 300K+), 170+ languages, 200+ countries, 3.5M+ articles per day.
- **Full text:** yes.
- **History:**
  - The live API covers 31 days, or about a year with `allowNewsHistory=true`.
  - The self-serve **Archive "covers the last 5 years"**, which is rolling, so 2022-11-30 drops out around late 2027. Older data comes as bulk dumps.
  - Fields: `published`, `crawled`, `updated`. `ts` filters on crawl time.
- **Price:**
  - $5 free credit per month. Pay-as-you-go is $0.01 per call plus $0.005 per result, so **~$45–55/mo live**.
  - **The archive per-post price is not published.**
  - "News API Lite" appears gone: its docs page returns 404, though the [Lite ToS](https://webz.io/tos-lite/) is still up.
- **Terms:**
  - §5(e) forbids training where the source restricts it, via an `AI_allow` field, but "does not prohibit… embeddings, retrieval-augmented generation… or inference".
  - §20: delete Data Derivatives within 30 days of termination. One-time archive purchases may be kept for the stated purpose.
  - §7: delete specific data on their notice.
- **Limits and Go:** 1 request/s per token. No Go SDK.
- **Verdict:** good terms and a cheap live feed. The unknown archive price and the 30-day delete-on-exit rule make it a live-only candidate.

### 4.4 Others checked (not recommended)

| API | Key facts (sources) | Why not |
|---|---|---|
| **Perigon** ([pricing](https://perigon.io/pricing), [CSA](https://perigon.io/CSA.pdf), [dates](https://perigon.io/docs/api/dates-times), [Go SDK](https://pkg.go.dev/github.com/goperigon/perigon-go-sdk)) | 240k sources, 25+ languages. History is 6 months on Individual ($25, personal use), 3 years on Launch ($225, "Limited commercial use", doesn't reach 2022-11-30), and 10+ years on Growth ($875). Best cutoff support of any vendor: `addDateFrom`/`addDateTo` filter on *index* time. The ToS and CSA are silent on AI. Official Go SDK. | Reaching 2022 costs $875/mo; AI terms unclear. |
| **NewsData.io** ([llms-full.txt](https://newsdata.io/llms-full.txt), [terms](https://newsdata.io/terms), [Go client](https://github.com/newsdataapi/newsdata-go-client)) | 100k+ sources, 206 countries, 90+ languages. Full text on paid plans. Archive depth: Basic 6 months ($199.99), Professional 2 years ($349.99), **Corporate 10 years ($1,299.99)**. `pubDate` and `fetched_at`. Attribution required. Official Go client. | Backfill depth only at $1,300/mo. |
| **World News API** ([pricing](https://worldnewsapi.com/pricing/), [terms](https://worldnewsapi.com/terms/)) | ~11k sources, 190 countries, 86+ languages. Full `text`, **since Jan 1, 2022**, $39/mo, official Go SDK. But §03: "You may not… in any way attempt to copy or store the information it provides". Caching only with written permission and "for a maximum of 1 hour". On exit, "delete all data you ever obtained". | **Ideal data, blocked by terms.** Only viable with written permission (O-N6). |
| **NewsAPI.org** ([pricing](https://newsapi.org/pricing), [terms](https://newsapi.org/terms)) | 150k sources. `content` is "truncated to 200 chars", and "we cannot provide the full content". 5-year rolling history on Business ($449/mo). The free plan "cannot be used in… production". | Snippets at $449/mo. |
| **Newscatcher** ([pricing](https://www.newscatcherapi.com/pricing), [fields](https://www.newscatcherapi.com/docs/news/response-fields.md), [terms](https://www.newscatcherapi.com/company/legal/terms-and-conditions)) | "No base article field holds the full body". Searches cover 30 days or 365 days; back to 2019 on Enterprise only. Official Go SDK. | No full text; archive is Enterprise-only. |
| **Diffbot** ([pricing](https://www.diffbot.com/pricing/), [archive changelog](https://www.diffbot.com/changelog/2026-06-15-kg-article-search-sortbydate-last-six-months-or-full-archive)) | Full `text`; the archive mode covers "2+ years" (reaching 2022 not confirmed); 25 credits per Knowledge Graph article, so the **backfill is ~$10–11k**. Its Article Extract API costs 1 credit per URL. | Too expensive; uncertain depth. |
| **Mediastack** ([pricing](https://mediastack.com/pricing), [terms](https://mediastack.com/terms)) | 7,500 sources; title + description only; day-level dates; archive depth not stated; end users may not "store… mediastack API Data". | No full text; storage restricted. |
| **TheNewsAPI** ([FAQ](https://www.thenewsapi.com/faq), [ToS](https://www.thenewsapi.com/tos)) | "We only provide a short snippet"; the ToS template bans "commercial endeavors" and "automated" access. | No full text. |
| **Currents** ([pricing](https://currentsapi.services/en/product/price), [FAQ](https://currentsapi.services/en/faq), [terms](https://currentsapi.services/terms)) | ≤ 1 year of history. "AI summaries or republication of article text need separate terms". Storage "beyond transient operational processing requires our prior written authorization". | History too short; terms exclude our use. |
| **AskNews** ([plans](https://my.asknews.app/en/plans), [terms](https://asknews.app/en/terms)) | Built for LLMs, and some content is licensed. But coverage "goes back to 2023". §5.2: "showing a model's output to your users… is Commercial Use", and §5.3 requires an Enterprise Licence for that. Storage only during the subscription, then deletion within 30 days. | Terms and depth. |
| **APITube** ([pricing](https://apitube.io/pricing), [FAQ](https://docs.apitube.io/platform/news-api/technical-faq)) | Marketed as "10+ years", but "stores news articles for 365 days". The site contradicts itself on full text. | Backfill impossible. |
| **Quantexa News API** (ex-Aylien) | Sales-led only. An old [Aylien pricing page](https://newsapi.aylien.com/pricing) mentions an archive back to 2012. | No public price or terms; not pursued. |

---

## 5. Search, SERP and scraping APIs

None of these gives a reliable **historical** news index. For the backfill they are at best URL finders. For live days we already have Claude's `web_search`/`web_fetch` (PLAN §5). Publication dates are always the vendor's **estimate**: Exa calls it "an estimate of the creation date", and Tavily its "best estimate of when the source was published or last updated".

| Service | Returns | Dates | Price | Storage / AI terms | Verdict |
|---|---|---|---|---|---|
| **Brave Search API** ([api](https://brave.com/search/api/), [news docs](https://api-dashboard.search.brave.com/app/documentation/news-search/get-started), [ToS](https://api-dashboard.search.brave.com/terms-of-service)) | Title, URL, description, up to 5 extra snippets | `freshness=2022-04-01to2022-07-30` on "page age"; index depth undocumented | $5 per 1k, $5 free/mo; the old "Data for AI" plans are gone | §3(b)(i): no "store, cache, or create a database of Search Results… other than transient storage". Storage only "with a custom plan" (FAQ). §3(b)(xiii): no training. | Snippets, and no storage on standard terms. |
| **Exa** ([pricing](https://exa.ai/pricing), [search](https://docs.exa.ai/reference/search), [ToS PDF](https://exa.ai/assets/Exa_Labs_Terms_of_Service.pdf)) | Full text via `contents.text` | `startPublishedDate`/`endPublishedDate`; crawl-date filters "Deprecated"; depth undocumented | $4–7 per 1k searches + $1 per 1k pages; $10 free/mo | ToS bars copying "except for temporary files… cached by your web browser… or as otherwise expressly permitted… in writing". The PDF is undated. | Technically strong; needs written storage permission. |
| **Tavily** ([search](https://docs.tavily.com/documentation/api-reference/endpoint/search), [credits](https://docs.tavily.com/documentation/api-credits), [storage FAQ](https://help.tavily.com/articles/1612400809-storing-caching-retaining-output), [terms](https://www.tavily.com/terms)) | Snippet + `raw_content` | `topic=news`, `start_date`/`end_date` on publish date; depth undocumented | 1k free credits/mo; Bootstrap $100 (15k credits) | "You may store… full page content, and complete API responses, including long-term… with no maximum retention period and no deletion requirement". It adds: "The underlying web content belongs to its publishers". | **The most permissive storage terms of any search API.** A good live-day backup if we ever drop Claude web_search; unproven for 2022. |
| **SerpApi Google News** ([api](https://serpapi.com/google-news-api), [pricing](https://serpapi.com/pricing), [legal](https://serpapi.com/legal)) | Title, source, link, `iso_date` | `google_news` has no absolute date parameter | $150/mo for 15k | No AI clause. Google sued SerpApi (No. 4:25-cv-10826); the DMCA claims were dismissed 2026-07-20, and current status is unclear ([SEL](https://searchengineland.com/google-loses-key-dmca-claims-against-serpapi-in-scraping-lawsuit-483185)). | Ruled out (no history, vendor risk). |
| **Bing News Search** ([retirement](https://learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement), [Grounding terms](https://www.microsoft.com/en-us/bing/apis/grounding-legal)) | **Retired 2025-08-11.** Its replacement, "Grounding with Bing Search" in Azure AI Agents, costs $14 per 1k and gives "no access to raw content" | `freshness` is "discovered" date | — | §4(b)(o): no "Copy, store, cache, archive, or create a database of Output" | **Gone.** |
| **Firecrawl** ([pricing](https://www.firecrawl.dev/pricing), [search](https://docs.firecrawl.dev/features/search), [ToS](https://www.firecrawl.dev/terms-of-service)) | Search (`sources: news`) + scrape to markdown | `tbs` custom range `cdr:1,cd_min:…,cd_max:…`, but the news `date` is relative ("3 months ago") | Standard $99/mo (100k credits); backfill ~1.3M credits | §7.a: "You accept all risks associated with any third-party, and its content". Official Go SDK. | Possible historical URL finder; all publisher risk on us. |
| **Jina Reader / Search** ([reader](https://jina.ai/reader/), [legal](https://jina.ai/legal/)) | URL → markdown; search returns top 5 in full | Search has no date filter | Token-based; 10M free tokens | §4.4: "the Customer shall be solely responsible…" | go-trafilatura already does this. |
| **Apify** ([pricing](https://apify.com/pricing), [terms](https://docs.apify.com/legal/general-terms-and-conditions), [Google News actor](https://apify.com/datacraft-tools/google-news)) | Google News results (no text); Smart Article Extractor (text) | `dateFrom`/`dateTo`, split into daily windows | "from $1.50 / 1,000 articles" + compute; ~$6k+ backfill | §5.8: "You are solely responsible for the legality". The extractor offers a Googlebot-headers option that "may help with some paywalls"; we wouldn't use it. | No. |
| **Zyte API** ([pricing](https://docs.zyte.com/zyte-api/pricing.html), [ToS](https://www.zyte.com/terms-policies/terms-of-service/)) | Fetch + `article` extraction (`articleBody`, `datePublished`) | Fetch only | $0.13–1.27 per 1k HTTP requests + extraction | §3.4: "It is up to you to determine the legality". §6.2 claims rights in "data generated through the Services" (odd). | Unblocking fallback only; adds no history. |
| **Bright Data** ([SERP pricing](https://brightdata.com/pricing/serp), [Archive API](https://brightdata.com/pricing/archive-api), [licence](https://brightdata.com/license)) | SERP ($1.5 per 1k); **Archive API**: ~624B cached pages filterable by domain and date, $1 per 1k pages, delivered in ≥ 2 days | Archive depth not stated | 5k free SERP requests/mo | §3: client "solely responsible"; §10.2(IV): Bright Data may reuse data collected for you | The Archive API is the only real Wayback alternative; ask sales how deep it goes. |

Also: Google deprecated the `num` parameter on 2025-09-11 (per Bright Data's docs), so any Google-scraping API now returns ~10 results per paid request.

---

## 6. Licensed-for-AI access

These are the only legitimate routes to paywalled and major publishers that forbid free automated or AI use.

### 6.1 TollBit: worth a pilot

- **Pages:** [quickstart](https://docs.tollbit.com/docs/quickstart.md), [dev overview](https://docs.tollbit.com/docs/dev-overview.md), [content](https://docs.tollbit.com/docs/content.md), [search](https://docs.tollbit.com/docs/licensed-search.md), [rates](https://docs.tollbit.com/docs/rates.md), [cache](https://docs.tollbit.com/docs/content-cache.md), [llms.txt](https://docs.tollbit.com/llms.txt).
- **Sign-up:** a developer account in the dashboard, a registered AgentID, an API key and a card via Stripe. **The docs mention no approval step**, so a small developer can buy.
- **Coverage:** "more than 7,000 publishers" (CEO, Mar 2026, [Business Standard](https://www.business-standard.com/companies/people/tollbit-is-about-monetising-ai-bot-traffic-says-cofounder-and-ceo-126030201054_1.html)). Third parties name AP, Forbes, Penske, Time and USA Today ([Prebid](https://prebid.org/the-new-tollbooths-ai-content-marketplaces-and-intermediaries-explained/)). **There's no official list**; whether a publisher is "ready to license" is checked through the API.
- **Full text:** the article body as markdown, with `published`, `modified`, `author` and `title` ([content](https://docs.tollbit.com/docs/content.md)).
- **History and search:**
  - You fetch any URL the publisher allows, so old articles work if they're still online.
  - `/dev/v2/search` takes `q`, `size`, up to 20 domains and `readyToLicense`, and returns ≤ 10 results with `publishedDate`, but **has no date filter**. URLs would come from Wikipedia citations, GAL or Event Registry.
  - TollBit's cache "is not a permanent archive".
- **Price:** set per page by each publisher, in micros. The docs' examples are **$0.005** (summarization licence) and **$0.01** (full display) ([rates](https://docs.tollbit.com/docs/rates.md)). A vendor estimate, not verified, says premium news is around $0.20 ([Presenc](https://presenc.ai/research/tollbit-publisher-licensing-2026)). At 20 articles/day and $0.005–0.01 that's ~$3–6/mo live and ~$150–300 for the backfill.
- **Licence:**
  - The Summarization licence is a "single use" for a summary, citation or grounding.
  - "Neither license allows for AI customers to utilize your content for training". These quotes come from search snippets; the [standard-licenses page](https://docs.tollbit.com/docs/standard-licenses) returned 404.
  - **Storage and reuse aren't addressed publicly.** The full text of the licence is only shown in the portal.
- **API:** REST + an MCP server. No Go SDK.
- **Verdict:** **the one realistic licensed route.** Pilot it only after reading the in-portal licence for storage (O-N1). It returns the current version of each page, so check `modified` against D+1 12:00.

### 6.2 Other marketplaces

| Route | Status (sources) | For us |
|---|---|---|
| **Cloudflare Pay per crawl / Pay Per Use** | Pay per crawl is "currently in closed beta" (docs updated 2026-07-28, [docs](https://developers.cloudflare.com/ai-crawl-control/features/pay-per-crawl/what-is-pay-per-crawl/)). Crawlers sign requests with Web Bot Auth, must be approved and connect Stripe ([blog](https://blog.cloudflare.com/introducing-pay-per-crawl/), [verify](https://developers.cloudflare.com/ai-crawl-control/features/pay-per-crawl/use-pay-per-crawl-as-ai-owner/verify-ai-crawler/)). A Discovery API was added 2025-12 ([changelog](https://developers.cloudflare.com/changelog/2025-12-10-pay-per-crawl-enhancements/)). Pay Per Use beta from 2026-09-30, "working directly with each buyer" ([blog](https://blog.cloudflare.com/pay-per-use/)). No public publisher list or rates. Cloudflare bought **Human Native** on 2026-01-15 ([press](https://www.cloudflare.com/press/press-releases/2026/cloudflare-strengthens-content-offering-to-ai-companies-with-acquisition-of-human-native/)). | Join the waitlist at most. Live pages only; no search or archive. |
| **Microsoft Publisher Content Marketplace** | A pilot. Buyers are Copilot, plus Yahoo being onboarded; publishers include AP, Business Insider, Condé Nast, Hearst, People Inc, USA Today and Vox Media ([Microsoft, Feb 2026](https://about.ads.microsoft.com/en/blog/post/february-2026/building-toward-a-sustainable-content-economy-for-the-agentic-web)). A "click-to-sign" contract for "any AI builder" is a goal, "not finalized yet" ([Digiday](https://digiday.com/media/qa-nikhil-kolar-vp-microsoft-ai-scales-its-click-to-sign-ai-content-marketplace/)). | Not open. Watch it. |
| **ProRata / Gist** | Products are for publishers and brands (Gist Answers, GEO); no buyer-side content API ([prorata.ai](https://prorata.ai/)). | Nothing to buy. |
| **Internet Licensing Collective** (ex-RSL Collective) | A blanket licence whose fee "scale[s] with each AI company's business"; the only named licensee is Yahoo Scout ([site](https://internetcollective.org/)). RSL 1.0 is a machine-readable licensing standard ([rslstandard.org](https://rslstandard.org/press/rsl-standard)). | No sign it fits a tiny buyer. |
| **Dappier, ScalePost, Newstex** | Dappier's licensing to AI builders is Enterprise-only ([pricing](https://dappier.com/pricing)). ScalePost and Newstex are demo or proposal only. | No. |
| **Big-lab deals** (AP with OpenAI and Google, Factiva in ChatGPT, Amazon's reported marketplace) | Closed, bilateral deals ([Digiday](https://digiday.com/media/ap-makes-its-archive-ai-ready-to-tap-the-enterprise-rag-boom), [TechCrunch](https://techcrunch.com/2026/02/10/amazon-may-launch-a-marketplace-where-media-sites-can-sell-their-content-to-ai-companies/)). | Not available to us. |

### 6.3 Enterprise archives

| Archive | Coverage and terms | Price | Small buyer? |
|---|---|---|---|
| **Factiva / Dow Jones** | **8,000+ sources licensed for GenAI** (as of 2026-01-20) across 160+ countries and 29 languages, incl. AP, WSJ, Washington Post, The Atlantic and USA Today ([Business Wire via Yahoo](https://finance.yahoo.com/news/dow-jones-factiva-surpasses-8-110000805.html)). Sold to enterprises for "conversational AI, summarization, deep research". About 20 GenAI enterprise deals ([Dow Jones SEC deck](https://www.sec.gov/Archives/edgar/data/1564708/000156470826000057/dowjones2026investorbrie.htm)). developer.dowjones.com wouldn't load, so archive depth and date filters for the GenAI set are not verified. | Not published. Third-party estimates put a research seat at ~$199–432/mo ([Capterra](https://www.capterra.com/p/234203/Factiva/)), but whether a seat permits AI use is not verified. | Almost certainly no. One sales email at most. |
| **LexisNexis Nexis Data+** | **23,000+ "Gen AI-approved" publications**, incl. AP, Gannett, McClatchy and SCMP ([press](https://nexisnewswire.com/lexisnexis-unveils-nexis-data-a-single-api-platform-giving-organizations-unprecedented-access-to-gen-ai-approved-licensed-news-content-and-high-quality-company-data/)). "More than 45 years" of data; firehose or archive; supports RAG ([pricing page](https://www.lexisnexis.com/en-us/professional/data/nexis-data-plus-pricing.page)). An ordinary Nexis seat ($342/mo, [store](https://store.lexisnexis.com/nexis)) is barred: "uploading… Materials into third party applications… that utilize AI Technologies is prohibited unless approved in writing" ([general terms, 2025-10-31](https://www.lexisnexis.com/en-us/terms/general/general-terms-10-31-2025.page)). | Quote only, "customized based on… data volume". | Unlikely to be affordable. |
| **ProQuest TDM Studio** (Clarivate) | "Neither Customer nor its Authorized Users may resell or make commercial use"; limited to "teaching, learning, research and analysis" ([supplemental terms, 2026-07-06](https://about.proquest.com/en/about/Supplemental-Terms-of-Use-TDM-Studio)). Text stays in the workbench; exports are capped at 15 MB per week ([CMU guide](https://guides.library.cmu.edu/c.php?g=1102076)). | Institutional. | No. |

---

## 7. Ruled out

| Option | Reason |
|---|---|
| Guardian API, NYT API, Reuters, AP, BBC RSS, Google News RSS | Already ruled out in PLAN §5.1 (terms ban AI use, robots blocks, opaque links). |
| GDELT DOC API for backfill | 3-month window (PLAN §5.1). |
| CC-NEWS raw WARCs | Deferred in PLAN §5.1: 13–27 GB/day, and big Western outlets block CCBot. No official index exists (§3.5). If CC-NEWS is wanted, INFINI-NEWS is the cheaper route. |
| NewsAPI.org, Newscatcher, Mediastack, TheNewsAPI | No full text (§4.4). |
| World News API | Terms forbid storage beyond a 1-hour cache and require deleting everything on exit (§4.4), unless we get written permission. |
| Currents, AskNews | Terms exclude our use (AI summaries / public model output) and their history is too short (§4.4). |
| APITube | API keeps 365 days (§4.4). |
| Perigon, NewsData.io (for backfill), Diffbot | 2022 depth costs $875–1,300/mo, or ~$10k for Diffbot (§4.4). NewsData.io stays possible for live days only. |
| Brave, Exa (on standard terms), Bing Grounding | Storage forbidden or restricted (§5). Bing News Search no longer exists. |
| SerpApi | No absolute historical dates; Google litigation (§5). |
| Apify, Zyte, Jina | Nothing our fetcher doesn't already do; all target-site legal risk falls on us (§5). |
| RSSHub | Mostly Chinese platform routes; scraping passes each site's terms to us; no history (§3.4). |
| news-please, newspaper3k | Archived / dead (§3.3). |
| ProQuest TDM Studio, ordinary Nexis/Factiva seats | Terms forbid commercial or AI use (§6.3). |
| Cloudflare pay per crawl, Microsoft PCM | Closed beta / pilot; no buyer sign-up (§6.2). |
| **Paywall-bypass tools** | See below. |

**Paywall-bypass tools: noted, not evaluated, will not be used.**
- **The tools:**
  - **Bypass Paywalls Clean** browser extensions. The GitLab repo was taken down in Apr 2024, and GitHub restricted the repo and its 3,879 forks after a News/Media Alliance DMCA §1201 notice in Aug 2024 ([TorrentFreak](https://torrentfreak.com/bypass-paywalls-clean-shut-down-for-dmca-anti-circumvention-violations-240820/)).
  - **12ft.io**, locked by its host on 2025-07-14 after News/Media Alliance action ([NMA](https://www.newsmediaalliance.org/takedown-of-12ftio/)).
  - **archive.today / archive.ph** scraping. Its registrar was subpoenaed by the FBI on 2025-10-30 ([TechSpot](https://www.techspot.com/news/110179-fbi-investigating-shadowy-owner-web-snapshot-service-archivetoday.html)).
  - "removepaywall"-style proxies (not checked).
- **Why we won't use them:**
  - They circumvent access controls, which DMCA §1201 prohibits independently of copyright.
  - They break the same publisher terms that made us rule those publishers out.
  - Publishers actively pursue takedowns.
  - A public, donation-funded project has no licensing defence.

---

## 8. Open questions for the owner **[OWNER]**

| ID | Question | Options / recommendation |
|---|---|---|
| **O-N1** | **Is there a data-source budget?** Decision 15 says "no paid news APIs in v1". | (a) **$0**: add GAL/GKG/GQG (+ Media Cloud). (b) **~€50/mo**: + GNews Essential. (c) **One-off ~$250–700, then $0 or $90/mo**: Event Registry for one backfill month (recommended), live optional. (d) A TollBit pilot (~$5/mo + ~$150–300 backfill) on top of any of these. |
| **O-N2** | **Do vendor-supplied articles follow `sources/policy.yaml`?** Vendors license their service, not the publishers' copyright. | Recommended: yes, filter vendor results through the same deny-list (Reuters, AP, NYT, BBC, Guardian), so decision O-8 stays coherent. Licensed TollBit content would be the only exception, since that's exactly what it licenses. |
| **O-N3** | **INFINI-NEWS** (free extracted CC-NEWS text, 2016 – Apr 2026, redistributed under "research exceptions") | Using it only for domains our Tier 3 policy would fetch anyway is close in posture to the Wayback fallback, and would cut the backfill's slowest step. But it's a third-party copy of copyrighted text. Yes / no? |
| **O-N4** | **GNews §7** ("substantial portions" database clause), if we choose GNews | Send one written question before buying (needs the owner's email). |
| **O-N5** | **Media Cloud**: ask whether HumanHistory fits "nonprofit" use, and whether higher quotas are available | Needs the owner's contact; optional. |
| **O-N6** | **World News API**: ask for written storage permission? | Only worth it if Event Registry and GNews are both rejected. Its data (full text from Jan 2022, $39/mo) is otherwise ideal. |
| **O-N7** | **TollBit account**: open a developer account (needs a card) to read the full licence and the list of "ready to license" publishers | Recommended if O-N1 allows any spend. Read-only research can't go further without it. |
| **O-N8** | **GDELT gap ~2025-06-15 → 07-01** (spot checks) | Phase 1 confirms with a full file listing. If real, those days get a "thin GDELT" flag, and a paid API (if bought) fills the gap. |

---

## 9. If we adopt the recommendations: concrete changes (for PLAN §5.2)

- **`gdelt` adapter:**
  - Also stream GAL minute files. Keep title, desc, outlet, lang and first-seen time for URLs attached to the day's top events, plus a sample of the long tail per language.
  - Stream GKG `<PAGE_TITLE>` and GQG quotes the same way.
  - Hindsight guard: file timestamp < D+1 12:00.
  - Cost: $0; the per-day download is measured in Phase 1.
- **New `newsapi` adapter** (if O-N1 = c):
  - Event Registry `getArticles`, per day, by category and by top Current Events / GDELT entities, with ≤ 5 concurrent requests.
  - Filter on `dateTimePub` < D+1 12:00, apply the policy deny-list (O-N2), and store bodies in `documents` like Tier 3 text.
  - The same adapter runs for live and backfill days, which keeps PLAN §5.1's "same sources live and backfill" property.
- **`tier3`:** add `go-htmldate` to recover publication dates on fetched pages. Optionally route eligible domains through INFINI-NEWS before Wayback (O-N3).
- **Footer credit:** unchanged. Event Registry requires no attribution, and GNews only "appreciates" it. If NewsData.io were ever used, it would require attribution.
