import type { Metadata } from "next";
import { connection } from "next/server";

import { DayJsonLd } from "@/components/DayJsonLd";
import { DayView } from "@/components/DayView";
import { getLatest } from "@/lib/api";
import { formatLong } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const day = await getLatest();
  if (!day) return { title: { absolute: "HumanHistory" } };
  return {
    title: { absolute: `HumanHistory — ${formatLong(day.date)}` },
    description: day.summary,
    alternates: { canonical: `/${day.date}` },
    openGraph: { images: [`/${day.date}/opengraph-image`] },
  };
}

/** The landing page shows the most recently finished day. It renders at request time, so the build never calls the private API. */
export default async function Home() {
  await connection();
  const day = await getLatest();
  return (
    <>
      {day ? <DayJsonLd day={day} /> : null}
      <DayView day={day} />
    </>
  );
}
