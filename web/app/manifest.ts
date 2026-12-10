import type { MetadataRoute } from "next";

import { BRAND, THEME } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/feed",
    name: BRAND,
    short_name: BRAND,
    description: "Your news, chosen and written for you.",
    start_url: "/feed",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: THEME.light,
    theme_color: THEME.light,
    categories: ["news"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
