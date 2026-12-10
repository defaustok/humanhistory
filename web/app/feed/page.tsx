import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { FeedApp } from "@/components/feed/FeedApp";
import type { FeedCounts } from "@/lib/api-types";
import { backendJSON } from "@/lib/backend";
import { translator } from "@/lib/i18n";
import { getCatalog, getLocale, getViewer, isOnboarded } from "@/lib/server-session";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("feed.forYou"), robots: { index: false } };
}

export default async function FeedPage({ searchParams }: PageProps<"/feed">) {
  const viewer = await getViewer();
  if (!viewer) {
    const i = (await searchParams).i;
    redirect(`/signin?returnTo=${encodeURIComponent(typeof i === "string" ? `/feed?i=${i}` : "/feed")}`);
  }
  if (!isOnboarded(viewer.me)) redirect("/onboarding");

  const [catalog, counts] = await Promise.all([
    getCatalog(viewer.caller),
    backendJSON<FeedCounts>(viewer.caller, "GET", `v1/feed/counts?since=${encodeURIComponent(new Date().toISOString())}`),
  ]);

  return <FeedApp me={viewer.me} topics={catalog.topics} initialUnread={counts.data?.unread ?? {}} />;
}
