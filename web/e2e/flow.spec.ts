import { expect, test } from "@playwright/test";

import { expectAccessible, freshIp, lastCode, uniqueEmail } from "./helpers";

test.describe("sign-in and onboarding", () => {
  test.beforeEach(async ({ page }) => {
    // One rate-limit bucket per test.
    await page.setExtraHTTPHeaders({ "x-real-ip": freshIp() });
  });

  test("full flow: landing → code → onboarding → first edition", async ({ page }) => {
    const email = uniqueEmail("flow");
    await page.goto("/");
    await page.getByRole("link", { name: "Sign in with your invite" }).first().click();
    await expect(page).toHaveURL(/\/signin/);

    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    const code = await lastCode(page, email);

    // A wrong code first: the error shows and the cells clear.
    const wrong = code === "000000" ? "111111" : "000000";
    await page.getByLabel("Digit 1 of 6").fill(wrong);
    await expect(page.getByRole("alert").filter({ hasText: "That code isn't right" })).toBeVisible();

    // Pasting the whole code fills every cell and signs in.
    await page.getByLabel("Digit 1 of 6").fill(code);
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 15_000 });

    // 1. Language
    await expect(page.getByRole("heading", { name: "Which language should Glyphier write in?" })).toBeVisible();
    await page.getByText("English", { exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    // 2. Country, by search
    await page.getByLabel("Search countries").fill("germ");
    await page.getByText("Germany", { exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    // 3. Interests: three are required
    const next = page.getByRole("button", { name: "Continue" });
    await page.getByRole("button", { name: "Artificial intelligence" }).click();
    await page.getByRole("button", { name: "Science" }).click();
    await expect(next).toBeDisabled();
    await page.getByLabel("Add your own").fill("Formula 1");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("3 selected")).toBeVisible();
    await expectAccessible(page, "onboarding interests");
    await next.click();

    // 4. Style, with a live preview that changes with the choice
    const preview = page.locator(".style-preview .card-bottom");
    const brief = await preview.innerText();
    await page.getByText("Story", { exact: true }).click();
    await expect(preview).not.toHaveText(brief);
    await page.getByRole("button", { name: "Start reading" }).click();

    // The first edition: a curating state with skeletons, then cards.
    await expect(page).toHaveURL(/\/feed$/);
    await expect(page.locator("article.card").first()).toBeVisible({ timeout: 25_000 });
    await expect(page.getByRole("navigation", { name: "Glyphier" }).getByRole("link", { name: /Formula 1/ })).toBeVisible();
    await expectAccessible(page, "feed");
  });

  test("an address that isn't invited is refused", async ({ page }) => {
    await page.goto("/signin");
    await page.getByLabel("Email").fill("stranger@example.org");
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "invite-only" })).toBeVisible();
  });

  test("an invalid email is caught before sending", async ({ page }) => {
    await page.goto("/signin");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "valid email" })).toBeVisible();
  });
});
