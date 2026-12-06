import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { getIndex, SITE_URL } from "@/lib/api";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // render at request time: the private API can't be reached during the build
  const days = await getIndex();
  const last = days[days.length - 1]?.date;
  return [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1, lastModified: last },
    ...days.map((d) => ({ url: `${SITE_URL}/${d.date}`, changeFrequency: "yearly" as const, priority: 0.6, lastModified: d.date })),
  ];
}
