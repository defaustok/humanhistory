/** The product name lives here only. The repo, Go module and Railway services keep the `humanhistory` name. */
export const BRAND = "Glyphier";
export const BRAND_DOMAIN = "glyphier.com";

/** Theme colours shared by the viewport meta, the manifest and the icons (match --bg and --ink in globals.css). */
export const THEME = {
  light: "#f8f8f7",
  dark: "#111110",
  ink: "#171614",
} as const;

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
