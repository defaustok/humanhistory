import { expect, test } from "@playwright/test";

import { backend, expectAccessible, readyFeed } from "./helpers";

test.describe("feed", () => {
  test("interest filter lives in the URL and Back returns", async ({ page }) => {
    await readyFeed(page, { tag: "filter" });
    const rail = page.getByRole("navigation", { name: "Glyphier" });
    await rail.getByRole("link", { name: /^Science/ }).click();
    await expect(page).toHaveURL(/\/feed\?i=\d+$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Science");
    await expect(rail.getByRole("link", { name: /^Science/ })).toHaveAttribute("aria-current", "page");
    // allInnerTexts doesn't wait: let the filtered page render before reading it.
    await expect(page.locator("article.card").first()).toBeVisible();
    await expect(page.locator("article.card .card-tag").first()).toContainText("Science");
    const tags = await page.locator("article.card .card-tag").allInnerTexts();
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toContain("Science");

    await page.goBack();
    await expect(page).toHaveURL(/\/feed$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("For you");
  });

  test("like, dislike with a reason, save, hide with undo", async ({ page }) => {
    await readyFeed(page, { tag: "react" });
    const cards = page.locator("article.card");

    const first = cards.nth(0);
    const firstTitle = await first.locator(".card-headline").innerText();
    await first.getByRole("button", { name: "Like", exact: true }).click();
    await expect(first.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "true");

    const second = cards.nth(1);
    await second.getByRole("button", { name: "Dislike", exact: true }).click();
    await page.getByRole("menuitem", { name: "Not my topic" }).click();
    await expect(second.getByRole("button", { name: "Dislike", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("status").filter({ hasText: "Glyphier will adjust" })).toBeVisible();

    const third = cards.nth(2);
    const savedTitle = await third.locator(".card-headline").innerText();
    await third.getByRole("button", { name: "Save", exact: true }).click();
    await expect(third.getByRole("button", { name: "Remove from saved" })).toHaveAttribute("aria-pressed", "true");

    // Reactions persist.
    await page.reload();
    await expect(page.locator("article.card", { hasText: firstTitle }).getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "true");

    // Saved filter.
    await page.getByRole("navigation", { name: "Glyphier" }).getByRole("link", { name: /^Saved/ }).click();
    await expect(page.locator("article.card")).toHaveCount(1);
    await expect(page.locator("article.card .card-headline")).toHaveText(savedTitle);
    await page.getByRole("navigation", { name: "Glyphier" }).getByRole("link", { name: /^For you/ }).click();

    // Hide, undo, hide again and let it commit.
    const target = page.locator("article.card").nth(3);
    const hiddenTitle = await target.locator(".card-headline").innerText();
    await target.getByRole("button", { name: "Hide", exact: true }).click();
    await expect(page.locator("article.card", { hasText: hiddenTitle })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator("article.card", { hasText: hiddenTitle })).toHaveCount(1);
    await page.locator("article.card", { hasText: hiddenTitle }).getByRole("button", { name: "Hide", exact: true }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeHidden({ timeout: 10_000 });
    await expect.poll(async () => (await backend(page, "GET", "feed?interest=all&limit=50")).body.items.some((i: { headline: string }) => i.headline === hiddenTitle)).toBe(false);
  });

  test("expanding a card reveals the whole body", async ({ page }) => {
    await readyFeed(page, { tag: "expand" });
    const card = page.locator("article.card").first();
    await card.getByRole("button", { name: "Read more" }).click();
    await expect(card.locator(".card-body")).toHaveAttribute("data-expanded", "true");
    await expect(card.getByRole("button", { name: "Show less" })).toBeVisible();
  });

  test("refresh curates, and new stories wait behind the pill", async ({ page }) => {
    await readyFeed(page, { tag: "pill" });
    const before = await page.locator("article.card").count();
    await page.getByRole("button", { name: "Refresh" }).first().click();
    await expect(page.getByRole("button", { name: "Curating…" }).first()).toBeVisible();
    // Reading further down: new stories don't push the page around, they wait in the pill.
    await page.mouse.wheel(0, 2400);
    const pill = page.getByRole("button", { name: /new stor/ });
    await expect(pill).toBeVisible({ timeout: 20_000 });
    await pill.click();
    await expect(pill).toBeHidden();
    await expect.poll(() => page.locator("article.card").count()).toBeGreaterThan(before);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(50);
  });

  test("tune box and memo editing", async ({ page }) => {
    await readyFeed(page, { tag: "memo" });
    await page.getByLabel("Tell Glyphier what you want more or less of").fill("More space, less crypto");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Got it" })).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(page.locator(".memo-view")).toContainText("More space, less crypto");
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Memo", { exact: true }).fill("Prefers science and space. No crypto.");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.reload();
    await expect(page.locator(".memo-view")).toHaveText("Prefers science and space. No crypto.");
    await expectAccessible(page, "settings");
  });

  test("settings: reorder interests with the arrows", async ({ page }) => {
    await readyFeed(page, { tag: "order" });
    await page.goto("/settings");
    const items = page.locator(".interest-item .interest-label");
    const [a, b] = await items.allInnerTexts();
    await page.getByRole("button", { name: `Move ${b} up` }).click();
    await expect(items.first()).toHaveText(b!);
    await page.reload();
    await expect(items.nth(0)).toHaveText(b!);
    await expect(items.nth(1)).toHaveText(a!);
  });

  test("delete account asks for the email and then succeeds", async ({ page }) => {
    const email = await readyFeed(page, { tag: "delete" });
    await page.goto("/settings");
    const button = page.getByRole("button", { name: "Delete account" });
    await expect(button).toBeDisabled();
    await page.getByLabel(`Type ${email} to confirm`).fill(email);
    await button.click();
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
    expect((await page.request.get("/api/backend/v1/me")).status()).toBe(401);
  });
});
