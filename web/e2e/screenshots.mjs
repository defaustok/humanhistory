// Re-takes docs/screenshots/ from a running server in fixture mode with the dev mailbox open
// (the same environment as playwright.config.ts). Usage:
//   node e2e/screenshots.mjs [baseURL] [outDir]     defaults http://localhost:3100, docs/screenshots
// SHOTS=feed-explainer,feed-briefing takes only the named scenes.
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, request } from "@playwright/test";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const base = (process.argv[2] ?? "http://localhost:3100").replace(/\/+$/, "");
const out = path.resolve(process.argv[3] ?? path.join(root, "docs/screenshots"));
const only = process.env.SHOTS ? new Set(process.env.SHOTS.split(",")) : null;

const VIEWPORTS = {
  phone: { width: 375, height: 812, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { width: 768, height: 1024, deviceScaleFactor: 1 },
  laptop: { width: 1280, height: 800, deviceScaleFactor: 1 },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  iphone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const ip = () => `10.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}`;

/** A signed-in API context for a fresh invited address; optionally onboarded. */
async function user(tag, profile) {
  const email = `${tag}-${Date.now()}@e2e.glyphier.test`;
  const api = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base, "x-real-ip": ip() } });
  const ok = async (res) => {
    if (!res.ok()) throw new Error(`${res.url()} → ${res.status()} ${await res.text()}`);
    return res;
  };
  await ok(await api.post("/api/auth/email-otp/send-verification-otp", { data: { email, type: "sign-in" } }));
  const { code } = await (await ok(await api.get(`/api/dev/last-code?email=${encodeURIComponent(email)}`))).json();
  await ok(await api.post("/api/auth/sign-in/email-otp", { data: { email, otp: code } }));
  if (profile) {
    await ok(await api.put("/api/backend/v1/me/profile", { data: { language: profile.language, country: profile.country, style: "context" } }));
    for (const topic_key of profile.topics) await ok(await api.post("/api/backend/v1/me/interests", { data: { kind: "topic", topic_key } }));
    for (const label of profile.custom ?? []) await ok(await api.post("/api/backend/v1/me/interests", { data: { kind: "custom", label } }));
    await ok(await api.put("/api/backend/v1/me/profile", { data: { onboarded: true } }));
    // Open the feed once so the first edition is curated before the browser looks.
    await api.get("/api/backend/v1/feed?interest=all&limit=1");
    for (let i = 0; i < 40; i++) {
      const page = await (await api.get("/api/backend/v1/feed?interest=all&limit=1")).json();
      if (page.items.length && !page.refreshing) break;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const state = await api.storageState();
  await api.dispose();
  return { email, state };
}

const browser = await chromium.launch();

async function shoot(name, { viewport, theme, state, locale = "en-US", fullPage = false }, act) {
  if (only && !only.has(name)) return;
  const context = await browser.newContext({
    ...VIEWPORTS[viewport],
    viewport: { width: VIEWPORTS[viewport].width, height: VIEWPORTS[viewport].height },
    colorScheme: theme,
    reducedMotion: "reduce",
    locale,
    storageState: state,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  await act(page);
  if (!VIEWPORTS[viewport].hasTouch) await page.mouse.move(0, 0); // no stray hover state in the shot
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const { width, height } = VIEWPORTS[viewport];
  const file = `${name}-${width}x${height}-${theme}.png`;
  await page.screenshot({ path: path.join(out, file), fullPage });
  console.log(`  ${file}`);
  await context.close();
}

const goto = (url) => async (page) => {
  await page.goto(`${base}${url}`, { waitUntil: "networkidle" });
};

const feed = (url = "/feed") => async (page) => {
  await page.goto(`${base}${url}`);
  await page.locator("article.card").first().waitFor({ timeout: 20_000 });
  await page.waitForLoadState("networkidle");
};

const onboardingTo = (step) => async (page) => {
  await page.goto(`${base}/onboarding`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  for (const name of ["Artificial intelligence", "Science", "Space", "Travel"]) await page.getByRole("button", { name, exact: true }).click();
  await page.getByLabel("Add your own").fill("Kyiv startups");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  if (step === 4) {
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByText("Context", { exact: true }).click();
  }
};

const menuOpen = async (page) => {
  await feed()(page);
  const card = page.locator("article.card").first();
  await card.getByRole("button", { name: "Dislike", exact: true }).click();
  await page.getByRole("menu").waitFor();
};

/** A card's explainer, open and written, scrolled to the top of the view. */
const explainerOpen = (headline) => async (page) => {
  await feed()(page);
  const card = page.locator("article.card", { hasText: headline });
  await card.locator(".card-foot .explain-btn").click();
  await card.locator(".ex-body").waitFor({ timeout: 20_000 });
  await card.evaluate((el) => el.scrollIntoView({ block: "start" }));
};

/** An interest tab's briefing, compact or with "More" open. */
const briefing = (label, more = false) => async (page) => {
  await feed()(page);
  await page.locator(`.sidebar a:has-text("${label}"):visible, .chipbar a:has-text("${label}"):visible`).first().click();
  await page.locator(".brief-summary").waitFor({ timeout: 20_000 });
  if (more) await page.locator(".brief-more").click();
};

const landingAt = (selector) => async (page) => {
  await goto("/")(page);
  await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: "start" }));
};

// A filtered run adds to the folder; a full run starts it over.
if (!only) await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

console.log("users…");
const reader = await user("shots", { language: "en", country: "DE", topics: ["ai", "science", "space", "travel", "markets"], custom: ["Kyiv startups"] });
const ruReader = await user("shots-ru", { language: "ru", country: "UA", topics: ["ai", "science", "travel"] });
const newcomer = await user("shots-new");

console.log("screens…");
for (const theme of ["light", "dark"]) {
  for (const viewport of ["phone", "tablet", "laptop"]) {
    await shoot("landing", { viewport, theme }, goto("/"));
    await shoot("feed", { viewport, theme, state: reader.state }, feed());
  }
  for (const viewport of ["phone", "laptop"]) {
    await shoot("signin", { viewport, theme }, goto("/signin"));
    await shoot("onboarding-interests", { viewport, theme, state: newcomer.state }, onboardingTo(3));
    await shoot("onboarding-style", { viewport, theme, state: newcomer.state }, onboardingTo(4));
    await shoot("feed-card-menu", { viewport, theme, state: reader.state }, menuOpen);
    await shoot("settings", { viewport, theme, state: reader.state }, goto("/settings"));
  }
}
for (const theme of ["light", "dark"]) {
  await shoot("feed-explainer", { viewport: "desktop", theme, state: reader.state }, explainerOpen("EU finalises"));
  await shoot("feed-explainer", { viewport: "phone", theme, state: reader.state }, explainerOpen("EU finalises"));
  await shoot("feed-update", { viewport: "laptop", theme, state: reader.state }, explainerOpen("night trains"));
  await shoot("feed-briefing", { viewport: "laptop", theme, state: reader.state }, briefing("Artificial intelligence"));
  await shoot("feed-briefing-more", { viewport: "laptop", theme, state: reader.state, fullPage: true }, briefing("Artificial intelligence", true));
  await shoot("feed-briefing", { viewport: "phone", theme, state: reader.state }, briefing("Science"));
  await shoot("landing-preview", { viewport: "laptop", theme }, landingAt(".lp-frame-wrap"));
  await shoot("landing-understand", { viewport: "laptop", theme }, landingAt("#understand"));
  await shoot("landing-understand", { viewport: "phone", theme }, landingAt("#understand"));
}
await shoot("landing-full", { viewport: "laptop", theme: "light", fullPage: true }, goto("/"));
await shoot("feed", { viewport: "desktop", theme: "light", state: reader.state }, feed());
await shoot("feed", { viewport: "iphone", theme: "light", state: reader.state }, feed());
await shoot("ru-landing", { viewport: "laptop", theme: "light", locale: "ru-RU" }, goto("/"));
await shoot("ru-feed", { viewport: "iphone", theme: "light", state: ruReader.state, locale: "ru-RU" }, feed());
await shoot("ru-feed-explainer", { viewport: "laptop", theme: "light", state: ruReader.state, locale: "ru-RU" }, explainerOpen("ЕС утвердил"));
await shoot("ru-feed-briefing", { viewport: "laptop", theme: "light", state: ruReader.state, locale: "ru-RU" }, briefing("Искусственный интеллект", true));

await browser.close();
console.log(`done → ${path.relative(process.cwd(), out)}`);
