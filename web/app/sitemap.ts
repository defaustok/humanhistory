import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/brand";

/** Only the landing page is public. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 }];
}
