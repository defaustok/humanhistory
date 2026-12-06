import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/*
 * Smoke tests in fixture mode. Dates are never hard-coded: the fixture window
 * moves with the clock, so every test reads it from /api/index first.
 */

type Entry = { date: string; title: string };

async function index(request: APIRequestContext): Promise<Entry[]> {
  const res = await request.get("/api/index");
  expect(res.ok()).toBe(true);
  const { days } = (await res.json()) as { days: Entry[] };
  expect(days.length).toBeGreaterThan(30);
  return days;
}

const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();

function urlDate(page: Page): string {
  return new URL(page.url()).pathname.slice(1);
}

async function expectShowing(page: Page, entry: Entry) {
  await expect(page).toHaveURL(new RegExp(`/${entry.date}$`));
  await expect.poll(async () => norm(await page.locator("h1.day-title").textContent()), { timeout: 8000 }).toBe(entry.title);
  await expect(page.locator(".date-heading time")).toHaveAttribute("datetime", entry.date);
}

/** Wait until the client has hydrated the dial and the first-load intro (if any) has finished. */
async function ready(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("data-intro", "done", { timeout: 8000 });
  await expect(page.locator(`.dial-ticks path[visibility="visible"]`).first()).toHaveAttribute("d", /M/);
}

test("the home page shows the latest day, server-rendered", async ({ page, request }) => {
  const days = await index(request);
  const latest = days[days.length - 1];

  const html = await (await request.get("/")).text();
  expect(html).toContain(latest.title.replace(/'/g, "&#x27;"));
  expect(html).toMatch(new RegExp(`rel="canonical" href="[^"]*/${latest.date}"`));

  await page.goto("/");
  await expect(page.locator("h1.day-title")).toHaveText(latest.title);
  await expect(page.getByTestId("dial")).toBeVisible();
  await expect(page.getByTestId("dial")).toHaveAttribute("aria-valuenow", String(days.length - 1));
  await expect(page.locator(".essay p").first()).toBeVisible();
  await expect(page.locator("footer")).toContainText("Built on open data from Wikipedia and the GDELT Project");
});

test("a dated URL server-renders that day", async ({ request }) => {
  const days = await index(request);
  const day = days[40];
  const res = await request.get(`/${day.date}`);
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain(`dateTime="${day.date}"`);
  expect(html).toContain('"@type":"Article"');
  const og = await request.get(`/${day.date}/opengraph-image`);
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toContain("image/png");
});

test("dragging the dial changes the URL and the essay", async ({ page, request }) => {
  const days = await index(request);
  const start = days[60];
  await page.goto(`/${start.date}`);
  await ready(page);

  const box = (await page.getByTestId("dial").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + 100;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Dragging to the right pulls earlier days under the quill.
  await page.mouse.move(x + 60, y, { steps: 6 });
  await page.mouse.move(x + 130, y, { steps: 12 });
  await page.waitForTimeout(120); // let the velocity settle so the throw is short
  await page.mouse.up();

  await expect.poll(() => urlDate(page), { timeout: 8000 }).not.toBe(start.date);
  const now = urlDate(page);
  expect(now < start.date).toBe(true);
  const entry = days.find((d) => d.date === now)!;
  await expectShowing(page, entry);
});

test("keyboard moves the dial and Back/Forward follow", async ({ page, request }) => {
  const days = await index(request);
  const i = 50;
  await page.goto(`/${days[i].date}`);
  await ready(page);
  const dial = page.getByTestId("dial");
  await dial.focus();

  await page.keyboard.press("ArrowLeft");
  await expectShowing(page, days[i - 1]);
  await page.keyboard.press("ArrowLeft");
  await expectShowing(page, days[i - 2]);
  await page.keyboard.press("ArrowRight");
  await expectShowing(page, days[i - 1]);
  await expect(dial).toHaveAttribute("aria-valuenow", String(i - 1));

  await page.goBack();
  await expectShowing(page, days[i - 2]);
  await page.goBack();
  await expectShowing(page, days[i - 1]);
  await page.goForward();
  await expectShowing(page, days[i - 2]);

  await dial.focus();
  await page.keyboard.press("End");
  await expectShowing(page, days[days.length - 1]);
  await page.keyboard.press("Home");
  await expectShowing(page, days[0]);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("swaps days with a plain cross-fade and no movement", async ({ page, request }) => {
    const days = await index(request);
    await page.goto(`/${days[20].date}`);
    await ready(page);
    await expect(page.locator(".essay")).toHaveCSS("opacity", "1");
    await page.getByTestId("dial").focus();
    await page.keyboard.press("ArrowRight");
    await expectShowing(page, days[21]);
    // nothing is left translated after the swap
    await expect(page.locator(".day-title")).toHaveCSS("transform", /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await expect(page.locator(".essay")).toHaveCSS("opacity", "1");
  });
});

test("an unknown or invalid date shows the not-found page with the dial", async ({ page, request }) => {
  for (const path of ["/2001-01-01", "/2026-02-30", "/not-a-day"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    await expect(page.locator("h1.day-title")).toHaveText("This day has not been written");
    await expect(page.getByTestId("dial")).toBeVisible();
  }
  // The dial still works from there.
  const days = await index(request);
  await ready(page);
  await page.getByTestId("dial").focus();
  await page.keyboard.press("ArrowLeft");
  await expectShowing(page, days[days.length - 2]);
});

test("the page is completely still at rest", async ({ page, request }) => {
  const days = await index(request);
  await page.goto(`/${days[45].date}`);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const a = await page.screenshot();
  await page.waitForTimeout(1000);
  const b = await page.screenshot();
  expect(Buffer.compare(a, b)).toBe(0);
  // Dial paths are not rewritten while idle.
  const before = await page.locator(`.dial-ticks path[visibility="visible"]`).first().getAttribute("d");
  await page.waitForTimeout(400);
  expect(await page.locator(`.dial-ticks path[visibility="visible"]`).first().getAttribute("d")).toBe(before);
});

test("the significance score and date use NumberFlow", async ({ page, request }) => {
  const days = await index(request);
  await page.goto(`/${days[10].date}`);
  await ready(page);
  await expect(page.locator(".date-heading number-flow-react")).toHaveCount(2);
  await expect(page.locator(".sig-value number-flow-react")).toHaveCount(1);
  // The entry number counts in the chronicle, and the scale fills to the score.
  await expect(page.locator(".entry-value")).toHaveCount(1);
  await expect(page.locator(".day-scale svg")).toBeVisible();
});

test("the first-load intro builds the page once, then leaves it as rendered", async ({ page, request }) => {
  const days = await index(request);
  await page.goto(`/${days[days.length - 1].date}`);
  await ready(page);
  // Line splits are reverted and nothing is left translated or faded.
  await expect(page.locator(".day-title .split-line")).toHaveCount(0);
  await expect(page.locator(".day-title")).toHaveCSS("opacity", "1");
  await expect(page.locator(".essay p").first()).toHaveCSS("transform", /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  // A reload in the same session skips it.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-intro", "done");
});

test("the day under the pointer shows a readout of its date and title", async ({ page, request }) => {
  const days = await index(request);
  const i = 50;
  await page.goto(`/${days[i].date}`);
  await ready(page);
  const box = (await page.getByTestId("dial").boundingBox())!;
  // Three ticks left of the nib, 32 px apart at the rim (desktop).
  await page.mouse.move(box.x + box.width / 2 - 3 * 32, box.y + 70);
  const readout = page.locator(".dial-readout");
  await expect(readout).toBeVisible();
  await expect(readout.locator(".ro-title")).toHaveText(days[i - 3].title);
  await page.mouse.move(box.x + 10, box.y - 200);
  await expect(readout).toBeHidden();
});

test("About opens a drawer that holds focus and closes with Escape", async ({ page, request }) => {
  const days = await index(request);
  await page.goto(`/${days[30].date}`);
  await ready(page);
  const trigger = page.getByRole("button", { name: "About" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "An artificial intelligence keeps a daily study of humanity." });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Claude");
  await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
  // Tab cycles inside the drawer.
  for (let k = 0; k < 4; k++) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("API guards", async ({ request }) => {
  expect((await request.get("/api/day/2026-02-30")).status()).toBe(400);
  expect((await request.get("/api/day/1999-01-01")).status()).toBe(404);
  expect((await request.get("/api/health")).status()).toBe(200);
  expect((await request.post("/api/revalidate", { data: { tags: ["index"] } })).status()).toBe(401);
  const wrong = await request.post("/api/revalidate", {
    data: { tags: ["index"] },
    headers: { authorization: "Bearer nope" },
  });
  expect(wrong.status()).toBe(401);
  const bad = await request.post("/api/revalidate", {
    data: { tags: ["../etc"] },
    headers: { authorization: "Bearer e2e-secret" },
  });
  expect(bad.status()).toBe(400);
  const ok = await request.post("/api/revalidate", {
    data: { tags: ["index", "latest"] },
    headers: { authorization: "Bearer e2e-secret" },
  });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ revalidated: ["index", "latest"] });
});

test("@mobile the dial sits at the bottom and never covers the text", async ({ page, request }) => {
  const days = await index(request);
  await page.goto(`/${days[30].date}`);
  await ready(page);
  const dial = page.getByTestId("dial");
  const vp = page.viewportSize()!;
  const dialBox = (await dial.boundingBox())!;
  expect(Math.round(dialBox.y + dialBox.height)).toBe(vp.height);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const footer = (await page.locator("footer").boundingBox())!;
  const dialTop = (await dial.boundingBox())!.y;
  expect(footer.y + footer.height).toBeLessThanOrEqual(dialTop + 1);
});
