// Takes the reference screenshots (docs/screenshots/) from a running server and
// checks that the page is completely still at rest.
// Usage: node e2e/screenshots.mjs [baseURL] [outDir]
import { mkdir, writeFile } from "node:fs/promises";

import { chromium, devices } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "docs/screenshots";
await mkdir(out, { recursive: true });

const { days } = await (await fetch(`${base}/api/index`)).json();
const latest = days[days.length - 1].date;
const pad = (n) => String(n).padStart(2, "0");

const browser = await chromium.launch();
const viewports = [
  { name: "desktop-1440x900", context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } },
  { name: "mobile-390x844", context: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 } },
];

/** Load a page and wait until the first-load intro has finished and the fonts are in. */
async function open(page, url) {
  await page.goto(url);
  await page.waitForSelector('html[data-intro="done"]', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
}

let still = true;
for (const vp of viewports) {
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ ...vp.context, colorScheme: scheme });
    const page = await ctx.newPage();
    await open(page, `${base}/${latest}`);
    await page.waitForTimeout(600);
    const a = await page.screenshot({ path: `${out}/${vp.name}-${scheme}.png` });
    await page.waitForTimeout(1200);
    const b = await page.screenshot();
    const same = Buffer.compare(a, b) === 0;
    still &&= same;
    console.log(`${vp.name}-${scheme}: still at rest = ${same}`);

    const dial = await page.getByTestId("dial").boundingBox();
    if (scheme === "light") {
      // The dial, magnified: hairlines should land on whole device pixels.
      const w = Math.min(520, dial.width);
      await page.screenshot({
        path: `${out}/${vp.name}-dial-detail.png`,
        clip: { x: dial.x + dial.width / 2 - w / 2, y: dial.y, width: w, height: dial.height },
      });
      if (vp.name.startsWith("desktop")) {
        // Keyboard focus: a window drawn around the nib and the selected day.
        await page.getByTestId("dial").focus();
        await page.keyboard.press("Shift");
        await page.waitForTimeout(200);
        await page.screenshot({
          path: `${out}/${vp.name}-dial-focus.png`,
          clip: { x: dial.x + dial.width / 2 - 160, y: dial.y, width: 320, height: dial.height },
        });
        await page.evaluate(() => document.activeElement?.blur());
        // Hover readout over a tick left of the nib.
        await page.mouse.move(dial.x + dial.width / 2 - 190, dial.y + 92);
        await page.waitForTimeout(600);
        await page.screenshot({
          path: `${out}/${vp.name}-hover-readout.png`,
          clip: { x: dial.x, y: dial.y - 24, width: dial.width, height: dial.height + 24 },
        });
        await page.mouse.move(8, 8);
        await page.waitForTimeout(400);
        // Reading progress: the selected tick thickens as the essay is read.
        await page.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * 0.6));
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${out}/${vp.name}-reading.png` });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(300);
      }
      // The About drawer.
      await page.click(".about-trigger");
      await page.waitForTimeout(1100);
      await page.screenshot({ path: `${out}/${vp.name}-about.png` });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      // Not-found keeps the dial.
      await open(page, `${base}/2001-01-01`);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}/${vp.name}-not-found.png` });
    } else if (vp.name.startsWith("desktop")) {
      await page.click(".about-trigger");
      await page.waitForTimeout(1100);
      await page.screenshot({ path: `${out}/${vp.name}-about-dark.png` });
    }
    await ctx.close();
  }
}

// Filmstrip of the first-load intro, on a controlled clock so frames are evenly spaced (100 ms apart).
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.clock.install();
  await page.goto(`${base}/${latest}`);
  await page.waitForSelector('html[data-intro="running"]', { timeout: 15000 });
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1);
  for (let f = 0; f <= 13; f++) {
    await page.screenshot({ path: `${out}/intro-${pad(f)}.png` });
    await page.clock.runFor(100);
  }
  await page.clock.resume();
  await ctx.close();
}

// Filmstrip of a slow drag across a month boundary: date heading, readout, labels and detent.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const first = days.findIndex((d, i) => i > 3 && d.date.endsWith("-01"));
  const start = days[Math.min(days.length - 1, first + 3)];
  await open(page, `${base}/${start.date}`);
  await page.waitForTimeout(400);
  const dial = await page.getByTestId("dial").boundingBox();
  const x = dial.x + dial.width / 2;
  const y = dial.y + 96;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // One day is 32 px at the rim: drag right ~6.5 days, pulling earlier days under the nib.
  for (let f = 0; f < 10; f++) {
    await page.mouse.move(x + 6 + f * 21, y, { steps: 3 });
    await page.waitForTimeout(90);
    await page.screenshot({ path: `${out}/scrub-${pad(f)}.png` });
  }
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${out}/scrub-${pad(10)}.png` });
  await ctx.close();
}

// Filmstrip of a day change one step back in time: the old day lifts away, the new title and
// standfirst descend into place line by line (direction-aware), the score counts.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await open(page, `${base}/${latest}`);
  await page.waitForTimeout(400);
  await page.getByTestId("dial").focus();
  await page.keyboard.press("ArrowLeft");
  for (let f = 0; f < 10; f++) {
    await page.screenshot({ path: `${out}/change-${pad(f)}.png`, clip: { x: 320, y: 0, width: 800, height: 700 } });
    await page.waitForTimeout(60);
  }
  await ctx.close();
}

// Filmstrips of the date rolling across a month boundary (keyboard) and a year change.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const i = days.findIndex((d) => d.date.endsWith("-01") && d.date.slice(5, 7) !== days[0].date.slice(5, 7));
  // A young chronicle may not cross a month yet; then only the year strip is taken.
  const strips = [
    i > 0 && { name: "roll-month", url: `${base}/${days[i - 1].date}`, key: "ArrowRight" },
    { name: "roll-year", url: `${base}/2001-01-01`, key: "Home" },
  ].filter(Boolean);
  for (const s of strips) {
    await open(page, s.url);
    await page.waitForTimeout(400);
    await page.getByTestId("dial").focus();
    const box = await page.locator(".date-heading").boundingBox();
    const clip = { x: box.x - 40, y: box.y - 10, width: box.width + 80, height: box.height + 20 };
    await page.keyboard.press(s.key);
    for (let f = 0; f < 6; f++) {
      await page.screenshot({ path: `${out}/${s.name}-${f}.png`, clip });
      await page.waitForTimeout(40);
    }
  }
  await ctx.close();
}

// Open Graph image.
const og = await fetch(`${base}/${latest}/opengraph-image`);
await writeFile(`${out}/og-image.png`, Buffer.from(await og.arrayBuffer()));

await browser.close();
console.log(`saved to ${out}; still at rest everywhere = ${still}`);
if (!still) process.exitCode = 1;
