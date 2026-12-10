/** The product name lives here only. The repo, Go module and Railway services keep the `humanhistory` name. */
export const BRAND = "Glyphier";
export const BRAND_DOMAIN = "glyphier.com";

/** Theme colours shared by the viewport meta, the manifest and the icons (match --bg in globals.css). */
export const THEME = {
  light: "#fbfaf7",
  dark: "#0f0f10",
  accent: "#c2461f",
} as const;

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
