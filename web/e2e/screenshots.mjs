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

const browser = await chromium.launch();
const viewports = [
  { name: "desktop-1440x900", context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } },
  { name: "mobile-390x844", context: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 } },
];

for (const vp of viewports) {
  for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ ...vp.context, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto(`${base}/${latest}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    const a = await page.screenshot({ path: `${out}/${vp.name}-${scheme}.png` });
    await page.waitForTimeout(1200);
    const b = await page.screenshot();
    console.log(`${vp.name}-${scheme}: still at rest = ${Buffer.compare(a, b) === 0}`);

    if (scheme === "light") {
      // The dial, magnified: hairlines should land on whole device pixels.
      const dial = await page.getByTestId("dial").boundingBox();
      await page.screenshot({
        path: `${out}/${vp.name}-dial-detail.png`,
        clip: { x: dial.x + dial.width / 2 - 160, y: dial.y, width: 320, height: dial.height },
      });
      // Not-found keeps the dial.
      await page.goto(`${base}/2001-01-01`);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${out}/${vp.name}-not-found.png` });
    }
    await ctx.close();
  }
}

// Filmstrips of the date rolling across a month boundary (keyboard) and a year change.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const i = days.findIndex((d) => d.date.endsWith("-01") && d.date.slice(5, 7) !== days[0].date.slice(5, 7));
  const strips = [
    { name: "roll-month", url: `${base}/${days[i - 1].date}`, key: "ArrowRight" },
    { name: "roll-year", url: `${base}/2001-01-01`, key: "Home" },
  ];
  for (const s of strips) {
    await page.goto(s.url);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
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
console.log(`saved to ${out}`);
