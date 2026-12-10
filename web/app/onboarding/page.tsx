import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Onboarding } from "@/components/onboarding/Onboarding";
import { LANGUAGE_CODES } from "@/lib/catalog";
import { COUNTRY_CODES } from "@/lib/onboarding-data";
import { pickLanguage, regionFromAcceptLanguage, translator } from "@/lib/i18n";
import { getAcceptLanguage, getCatalog, getLocale, getRequestTime, getViewer, isOnboarded } from "@/lib/server-session";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return { title: t("onboarding.language.title"), robots: { index: false } };
}

export default async function OnboardingPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?returnTo=%2Fonboarding");
  if (isOnboarded(viewer.me)) redirect("/feed");

  const [catalog, acceptLanguage] = await Promise.all([getCatalog(viewer.caller), getAcceptLanguage()]);
  const region = regionFromAcceptLanguage(acceptLanguage);
  return (
    <Onboarding
      me={viewer.me}
      catalog={catalog}
      initialLanguage={pickLanguage(acceptLanguage, [...LANGUAGE_CODES], "en")}
      initialCountry={COUNTRY_CODES.includes(region) ? region : ""}
      now={getRequestTime()}
    />
  );
}
