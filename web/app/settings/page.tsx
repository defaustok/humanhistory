import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SettingsApp } from "@/components/settings/SettingsApp";
import type { FeedCounts } from "@/lib/api-types";
import { backendJSON } from "@/lib/backend";
import { translator } from "@/lib/i18n";
import { getCatalog, getLocale, getViewer, isOnboarded } from "@/lib/server-session";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("settings.title"), robots: { index: false } };
}

export default async function SettingsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?returnTo=%2Fsettings");
  if (!isOnboarded(viewer.me)) redirect("/onboarding");

  const [catalog, counts] = await Promise.all([
    getCatalog(viewer.caller),
    backendJSON<FeedCounts>(viewer.caller, "GET", `v1/feed/counts?since=${encodeURIComponent(new Date().toISOString())}`),
  ]);

  // Remounts on a language change, so interest labels and copy come back in the new language.
  return <SettingsApp key={viewer.me.profile?.language} me={viewer.me} catalog={catalog} unread={counts.data?.unread ?? {}} />;
}
