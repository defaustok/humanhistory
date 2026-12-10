// Renders the Glyphier mark (components/BrandMark.tsx) into the PWA and Apple touch icons.
// Usage: node scripts/icons.mjs   (needs the Playwright Chromium: pnpm exec playwright install chromium)
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const INK = "#171614";
const PAPER = "#f8f8f7";
const G = "M14.5 6.85A5.5 5.5 0 1 0 15.48 10.48H10.6";

/** `tile`: the rounded mark on transparency. `bleed`: full-square ink with the G scaled into the safe zone. */
function svg(kind, glyphScale = 1) {
  const offset = 10 - 10 * glyphScale;
  const glyph = `<path d="${G}" fill="none" stroke="${PAPER}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(${offset} ${offset}) scale(${glyphScale})"/>`;
  const shape = kind === "tile" ? `<rect width="20" height="20" rx="5.5" fill="${INK}"/>` : `<rect width="20" height="20" fill="${INK}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="100%" height="100%">${shape}${glyph}</svg>`;
}

const outputs = [
  { file: "public/icons/icon-192.png", size: 192, kind: "tile", scale: 1 },
  { file: "public/icons/icon-512.png", size: 512, kind: "tile", scale: 1 },
  // Maskable icons get cropped to a circle: keep the G inside the central 60%.
  { file: "public/icons/icon-maskable-512.png", size: 512, kind: "bleed", scale: 0.72 },
  // iOS rounds the corners itself and shows transparency as black.
  { file: "app/apple-icon.png", size: 180, kind: "bleed", scale: 0.86 },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const out of outputs) {
  await page.setViewportSize({ width: out.size, height: out.size });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent">${svg(out.kind, out.scale)}</body></html>`,
  );
  const target = path.join(root, out.file);
  await mkdir(path.dirname(target), { recursive: true });
  await page.screenshot({ path: target, omitBackground: out.kind === "tile", clip: { x: 0, y: 0, width: out.size, height: out.size } });
  console.log(`wrote ${out.file}`);
}
await browser.close();
