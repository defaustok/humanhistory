import { expect, type Page, test } from "@playwright/test";

import { expectAccessible, readyFeed } from "./helpers";

const SECTIONS = [
  "What happened",
  "Why it matters",
  "What could happen next",
  "Background you need",
  "Terms",
  "What to watch",
  "What's still unclear",
  "Sources",
];

/** `open` events the page has sent for one card, across every POST /feed/events batch. */
function countOpens(page: Page, itemId: () => number | null) {
  let opens = 0;
  page.on("request", (request) => {
    if (!request.url().endsWith("/api/backend/v1/feed/events") || request.method() !== "POST") return;
    const events = (request.postDataJSON() as { events: Array<{ item_id: number; kind: string }> }).events;
    opens += events.filter((e) => e.kind === "open" && e.item_id === itemId()).length;
  });
  return () => opens;
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("understanding", () => {
  test("a card opens into its full explanation: preparing, then every section", async ({ page }) => {
    let cardId: number | null = null;
    const opens = countOpens(page, () => cardId);
    await readyFeed(page, { tag: "explain" });

    const card = page.locator("article.card", { hasText: "EU finalises the rulebook" });
    cardId = Number(await card.getAttribute("data-id"));
    // The collapsed card: bottom line, consequence rows, the Explain button and the outlet count.
    await expect(card.locator(".card-bottom")).not.toBeEmpty();
    await expect(card.locator(".next-row").first()).toContainText(/^(Likely|Possible|Unlikely) · (days|weeks|months|years)/);
    await expect(card.locator(".outlets")).toContainText(/^\d+ outlets$/);

    const toggle = card.getByRole("button", { name: "Explain", exact: true });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const explainer = card.locator(".explainer");
    await expect(explainer).toHaveAttribute("id", (await toggle.getAttribute("aria-controls"))!);
    await expect(explainer.locator(".ex-state-title")).toHaveText("Preparing the full explanation…");

    for (const name of SECTIONS) await expect(explainer.getByRole("heading", { name, exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(explainer.getByText(/^Based on \d+ reports?$/)).toBeVisible();
    await expect(explainer.locator(".ex-terms dt").first()).not.toBeEmpty();
    await expect(explainer.locator(".next-who").first()).toContainText("Affects:");
    await expect(explainer.getByRole("link").first()).toHaveAttribute("target", "_blank");
    await expectAccessible(page, "feed with an explainer open");

    // Closing from the end returns focus to the toggle; reopening reuses the explanation.
    await explainer.getByRole("button", { name: "Close explanation" }).click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
    await expect(card.locator(".explainer")).toHaveCount(0);
    await toggle.click();
    await expect(card.locator(".explainer").getByRole("heading", { name: "What happened" })).toBeVisible();
    await expect(card.getByText("Preparing the full explanation…")).toHaveCount(0);

    // Opening twice still reports one `open` (events flush every 10 s).
    await expect.poll(opens, { timeout: 15_000 }).toBe(1);
  });

  test("an update card says what changed, and its explanation leads with it", async ({ page }) => {
    await readyFeed(page, { tag: "update" });
    const card = page.locator("article.card", { hasText: "Black Sea" });
    await expect(card.locator(".card-meta")).toContainText("Update");
    await expect(card.locator(".card-changed")).toContainText("What changed");
    await expect(card.locator(".card-bottom")).toHaveCount(0);
    await card.getByRole("button", { name: "Explain", exact: true }).click();
    await expect(card.locator(".explainer .ex-label").first()).toHaveText("What changed", { timeout: 15_000 });
    await expect(card.locator(".explainer .ex-changed")).not.toBeEmpty();

    // When the explanation's "What changed" is the card's own, word for word, it isn't repeated.
    const trains = page.locator("article.card", { hasText: "night trains" });
    await expect(trains.locator(".card-changed")).toBeVisible();
    await trains.getByRole("button", { name: "Explain", exact: true }).click();
    await expect(trains.locator(".explainer .ex-label").first()).toHaveText("What happened", { timeout: 15_000 });
    await expect(trains.locator(".explainer .ex-changed")).toHaveCount(0);
  });

  test("an interest tab shows where things stand, and a story link scrolls to its card", async ({ page }) => {
    await readyFeed(page, { tag: "brief" });
    await page.getByRole("navigation", { name: "Glyphier" }).getByRole("link", { name: /^Artificial intelligence/ }).click();
    const panel = page.locator("section.brief");
    await expect(panel.getByRole("heading", { name: "Where things stand · Artificial intelligence" })).toBeVisible();
    await expect(panel.getByText("Putting together where things stand…")).toBeVisible();
    await expect(panel.locator(".brief-summary")).not.toBeEmpty({ timeout: 15_000 });
    await expect(panel.locator(".brief-time")).toHaveText(/^updated \d+m ago$/);

    // Compact: the summary and the forces' titles; the rest behind "More".
    expect(await panel.locator(".force").count()).toBeGreaterThanOrEqual(3);
    await expect(panel.locator(".force-more")).toHaveCount(0);
    await panel.getByRole("button", { name: "More" }).click();
    await expect(panel.getByRole("button", { name: "Less" })).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator(".force-more").first()).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Changed" })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Watch next" })).toBeVisible();
    // A story outside the reader's feed is plain text.
    await expect(panel.locator("span.force-story").first()).toBeVisible();
    await expectAccessible(page, "briefing panel");

    const link = panel.locator("a.force-link").last();
    const anchor = (await link.getAttribute("href"))!;
    await link.click();
    const card = page.locator(anchor);
    await expect(card).toHaveAttribute("data-flash", "true");
    await expect(card).toBeInViewport();
    await expect(card.locator(".card-headline button")).toBeFocused();
    await expect(card).not.toHaveAttribute("data-flash", "true", { timeout: 5_000 });
  });

  test("an area without enough news shows no briefing", async ({ page }) => {
    await readyFeed(page, { tag: "nobrief" });
    const answered = page.waitForResponse((r) => r.url().includes("/briefing") && r.status() === 204);
    await page.getByRole("navigation", { name: "Glyphier" }).getByRole("link", { name: /^Travel/ }).click();
    await answered;
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Travel");
    await expect(page.locator("article.card").first()).toBeVisible();
    await expect(page.locator("section.brief")).toHaveCount(0);
  });

  test("Russian: card, explanation and briefing", async ({ page }) => {
    await readyFeed(page, { tag: "ru", language: "ru" });
    const card = page.locator("article.card", { hasText: "ЕС утвердил свод правил" });
    await expect(card.locator(".next-meta").first()).toHaveText(/^(Вероятно|Возможно|Маловероятно) · (дни|недели|месяцы|годы)$/);
    await expect(card.locator(".outlets")).toContainText(/^\d+ издани(е|я|й)$/);
    await card.getByRole("button", { name: "Разбор", exact: true }).click();
    await expect(card.locator(".ex-state-title")).toHaveText("Готовим подробный разбор…");
    for (const name of ["Что произошло", "Почему это важно", "Что может произойти дальше", "Термины", "Что пока неясно"]) {
      await expect(card.getByRole("heading", { name, exact: true })).toBeVisible({ timeout: 15_000 });
    }
    await expect(card.getByRole("button", { name: "Свернуть разбор" })).toBeVisible();

    await page.getByRole("navigation", { name: "Glyphier" }).getByRole("link", { name: /^Искусственный интеллект/ }).click();
    const panel = page.locator("section.brief");
    await expect(panel.getByRole("heading", { name: "Положение дел · Искусственный интеллект" })).toBeVisible();
    await expect(panel.locator(".brief-time")).toHaveText(/^обновлено \d+ мин назад$/, { timeout: 15_000 });
    await expect(panel.getByRole("button", { name: "Подробнее" })).toBeVisible();
  });
});

test.describe("understanding on a phone @mobile", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("an open explanation and a briefing fit 375px @mobile", async ({ page }) => {
    await readyFeed(page, { tag: "phone" });
    const card = page.locator("article.card", { hasText: "EU finalises the rulebook" });
    await card.getByRole("button", { name: "Explain", exact: true }).click();
    await expect(card.getByRole("heading", { name: "Terms", exact: true })).toBeVisible({ timeout: 15_000 });
    await noHorizontalScroll(page);
    await expectAccessible(page, "phone feed with an explainer open");

    await page.getByRole("navigation", { name: "Interests" }).getByRole("link", { name: /^Science/ }).click();
    const panel = page.locator("section.brief");
    await expect(panel.locator(".brief-summary")).not.toBeEmpty({ timeout: 15_000 });
    await panel.getByRole("button", { name: "More" }).click();
    await expect(panel.locator(".force-more").first()).toBeVisible();
    await noHorizontalScroll(page);
  });
});
