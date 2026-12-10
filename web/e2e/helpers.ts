import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** A new invited address per test (ALLOWED_EMAILS admits the whole e2e domain). */
export function uniqueEmail(tag: string): string {
  return `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.glyphier.test`;
}

/** better-auth rate-limits per IP; each test gets its own so parallel workers don't share a bucket. */
export function freshIp(): string {
  const n = () => Math.floor(Math.random() * 254) + 1;
  return `10.${n()}.${n()}.${n()}`;
}

/** Same origin as playwright.config.ts: mutations need it to pass the CSRF check. */
const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
function origin(page: Page): string {
  void page;
  return ORIGIN;
}

/** Reads the last code the dev mailbox recorded for `email`. */
export async function lastCode(page: Page, email: string): Promise<string> {
  let code = "";
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/dev/last-code?email=${encodeURIComponent(email)}`);
      if (!res.ok()) return "";
      code = ((await res.json()) as { code: string }).code;
      return code;
    })
    .toMatch(/^\d{6}$/);
  return code;
}

/** Signs in through the auth API (the UI flow has its own test). Cookies land in the page's context. */
export async function signIn(page: Page, email: string): Promise<void> {
  const headers = { origin: origin(page), "x-real-ip": freshIp() };
  const sent = await page.request.post("/api/auth/email-otp/send-verification-otp", { data: { email, type: "sign-in" }, headers });
  expect(sent.ok(), await sent.text()).toBeTruthy();
  const otp = await lastCode(page, email);
  const signed = await page.request.post("/api/auth/sign-in/email-otp", { data: { email, otp }, headers });
  expect(signed.ok(), await signed.text()).toBeTruthy();
}

/** One call to the Go API contract through the web proxy, as the signed-in user. */
export async function backend(page: Page, method: "GET" | "POST" | "PUT" | "DELETE", path: string, data?: unknown) {
  const res = await page.request.fetch(`/api/backend/v1/${path}`, {
    method,
    data,
    headers: { origin: origin(page), "content-type": "application/json" },
  });
  return { status: res.status(), body: res.status() === 204 ? null : await res.json().catch(() => null) };
}

type Onboard = { language?: string; country?: string; style?: string; topics?: string[]; custom?: string[] };

/** Finishes onboarding through the API: profile, interests, then `onboarded: true`. */
export async function onboard(page: Page, { language = "en", country = "DE", style = "brief", topics = ["ai", "science", "travel"], custom = [] }: Onboard = {}) {
  expect((await backend(page, "PUT", "me/profile", { language, country, style })).status).toBe(200);
  for (const topic_key of topics) expect((await backend(page, "POST", "me/interests", { kind: "topic", topic_key })).status).toBeLessThan(300);
  for (const label of custom) expect((await backend(page, "POST", "me/interests", { kind: "custom", label })).status).toBeLessThan(300);
  expect((await backend(page, "PUT", "me/profile", { onboarded: true })).status).toBe(200);
}

/** A signed-in, onboarded user on /feed with the first edition on screen. */
export async function readyFeed(page: Page, options: Onboard & { tag?: string } = {}) {
  const email = uniqueEmail(options.tag ?? "feed");
  await page.goto("/");
  await signIn(page, email);
  await onboard(page, options);
  await page.goto("/feed");
  await expect(page.locator("article.card").first()).toBeVisible({ timeout: 20_000 });
  return email;
}

/** WCAG 2.1 A/AA through axe. */
export async function expectAccessible(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
  expect(summary, `axe violations on ${label}`).toEqual([]);
}
