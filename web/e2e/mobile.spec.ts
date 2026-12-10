import { expect, test } from "@playwright/test";

import { expectAccessible, readyFeed } from "./helpers";

test.describe("mobile @mobile", () => {
  test("chip bar replaces the sidebar and filters the feed @mobile", async ({ page }) => {
    await readyFeed(page, { tag: "mobile" });
    await expect(page.getByRole("navigation", { name: "Glyphier" })).toBeHidden();
    const chips = page.getByRole("navigation", { name: "Interests" });
    await expect(chips).toBeVisible();
    await chips.getByRole("link", { name: /^Travel/ }).click();
    await expect(page).toHaveURL(/\/feed\?i=\d+$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Travel");
    await expect(chips.getByRole("link", { name: /^Travel/ })).toHaveAttribute("aria-current", "page");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectAccessible(page, "mobile feed");
  });

  test("landing fits the screen @mobile", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.locator("#understand").scrollIntoViewIfNeeded();
    await expect(page.locator("#understand .understand-step")).toHaveCount(3);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectAccessible(page, "mobile landing");
  });
});
