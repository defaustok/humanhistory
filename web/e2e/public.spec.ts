import { expect, test } from "@playwright/test";

import { expectAccessible } from "./helpers";

test.describe("public pages", () => {
  test("landing: hero, live preview, sections, no horizontal scroll", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Understand the news that matters to you.");
    await expect(page.getByRole("link", { name: "Sign in with your invite" }).first()).toBeVisible();

    // The framed preview is the real sidebar and cards: the first card's explainer is open, rows filter.
    const frame = page.getByRole("figure", { name: "A live preview of the Glyphier feed" });
    await expect(frame.locator("article.card")).toHaveCount(3);
    const first = frame.locator("article.card").first();
    await expect(first.getByRole("button", { name: "Explain", exact: true })).toHaveAttribute("aria-expanded", "true");
    await expect(first.getByRole("heading", { name: "What happened" })).toBeVisible();
    await expect(first.locator(".next-row").first()).toBeVisible();
    await frame.getByRole("link", { name: /^Science/ }).click();
    await expect(frame.locator("article.card")).toHaveCount(1);
    await frame.getByRole("button", { name: "Explain", exact: true }).click();
    await expect(frame.getByRole("heading", { name: "Why it matters" })).toBeVisible();

    // What happened → why it matters → what comes next.
    const steps = page.locator("#understand .understand-step");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(2).locator(".next-row").first()).toContainText(/Likely|Possible|Unlikely/);

    await expect(page.locator("#how .tile")).toHaveCount(3);
    await expect(page.locator("#learn .learn li")).toHaveCount(4);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectAccessible(page, "landing (light)");
  });

  test("landing in dark mode passes axe", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page, "landing (dark)");
  });

  test("landing follows Accept-Language: Russian", async ({ browser }) => {
    const context = await browser.newContext({ locale: "ru-RU", serviceWorkers: "block" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Понимайте новости, которые важны вам.");
    await expect(page.locator("#understand .understand-step").first()).toContainText("Что произошло");
    await context.close();
  });

  test("sign-in page renders and passes axe", async ({ page }) => {
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Sign in to Glyphier" })).toBeVisible();
    await expectAccessible(page, "sign-in");
  });

  test("app pages redirect to sign-in when signed out", async ({ page }) => {
    await page.goto("/feed?i=saved");
    await expect(page).toHaveURL(/\/signin\?returnTo=%2Ffeed%3Fi%3Dsaved/);
    const res = await page.request.get("/api/backend/v1/me");
    expect(res.status()).toBe(401);
  });

  test("PWA manifest, icons, robots and sitemap", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBeTruthy();
    const manifest = await (await request.get(href!)).json();
    expect(manifest).toMatchObject({ name: "Glyphier", start_url: "/feed", display: "standalone" });
    const purposes = manifest.icons.map((i: { purpose: string }) => i.purpose);
    expect(purposes).toContain("maskable");
    for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
    expect((await request.get("/sw.js")).status()).toBe(200);
    expect(await page.locator('link[rel="apple-touch-icon"]').count()).toBeGreaterThan(0);
    expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /feed");
    expect(await (await request.get("/sitemap.xml")).text()).toContain("<loc>");
  });
});
