/**
 * Helpers for app/api/favicon: which domains may be fetched, and the letter monogram used
 * whenever a favicon is missing, oversized or not a raster image.
 */

export const DOMAIN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
export const WEEK = 7 * 24 * 60 * 60;
export const MAX_BYTES = 64 * 1024;
export const RASTER = /^image\/(?:x-icon|vnd\.microsoft\.icon|png|gif|jpeg|webp)$/;

// The response is an image, never a document: no scripts, no sniffing.
export const SAFE = {
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "x-content-type-options": "nosniff",
};

export function normalizeDomain(raw: string | null): string | null {
  const domain = (raw ?? "").trim().toLowerCase().replace(/^www\./, "");
  return DOMAIN.test(domain) ? domain : null;
}

export function monogramSvg(domain: string | null): string {
  const letter = (domain?.charAt(0) ?? "").toUpperCase() || "·";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">` +
    `<rect width="28" height="28" rx="6" fill="#8A8986" fill-opacity="0.22"/>` +
    `<text x="14" y="19" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="15" font-weight="600" fill="#6A6967">${letter}</text>` +
    `</svg>`
  );
}
