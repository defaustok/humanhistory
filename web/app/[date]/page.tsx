import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DayJsonLd } from "@/components/DayJsonLd";
import { DayView } from "@/components/DayView";
import { getDay } from "@/lib/api";
import { formatLong, isValidDate } from "@/lib/dates";

// No generateStaticParams: a day renders on first request and is then cached.
// The build never reaches the private API.

export async function generateMetadata({ params }: PageProps<"/[date]">): Promise<Metadata> {
  const { date } = await params;
  if (!isValidDate(date)) return { title: "An unwritten day" };
  const day = await getDay(date);
  if (!day) return { title: "An unwritten day", robots: { index: false } };
  return {
    title: `${day.title} · ${formatLong(day.date)}`,
    description: day.summary,
    alternates: { canonical: `/${day.date}` },
    openGraph: { type: "article", title: day.title, description: day.summary, publishedTime: day.published_at },
  };
}

export default async function DayPage({ params }: PageProps<"/[date]">) {
  const { date } = await params;
  if (!isValidDate(date)) notFound();
  const day = await getDay(date);
  if (!day) notFound();
  return (
    <>
      <DayJsonLd day={day} />
      <DayView day={day} />
    </>
  );
}
