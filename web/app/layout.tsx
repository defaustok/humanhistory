import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter, Source_Serif_4 } from "next/font/google";
import Script from "next/script";

import { I18nProvider } from "@/components/I18nProvider";
import { ServiceWorker } from "@/components/ServiceWorker";
import { BRAND, SITE_URL, THEME } from "@/lib/brand";
import { translator } from "@/lib/i18n";
import { getLocale } from "@/lib/server-session";

import "./globals.css";

// Display and headlines: light weight at the display optical size (docs/DESIGN.md).
const serif = Source_Serif_4({
  subsets: ["latin", "cyrillic"],
  axes: ["opsz"],
  variable: "--font-serif",
  display: "swap",
});

// UI and body.
const sans = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-sans",
  display: "swap",
});

// Counts and timestamps.
const mono = Geist_Mono({
  subsets: ["latin", "cyrillic"],
  variable: "--font-mono",
  display: "swap",
});

const DESCRIPTION =
  "A personal news feed. Glyphier reads thousands of sources around the clock and writes up the stories that matter to you, with the original reporting one tap away.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${BRAND}: your news, chosen for you`, template: `%s · ${BRAND}` },
  description: DESCRIPTION,
  applicationName: BRAND,
  appleWebApp: { capable: true, title: BRAND, statusBarStyle: "default" },
  formatDetection: { telephone: false },
  openGraph: { siteName: BRAND, type: "website", description: DESCRIPTION },
  twitter: { card: "summary" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME.light },
    { media: "(prefers-color-scheme: dark)", color: THEME.dark },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const t = translator(locale);
  const umamiSrc = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const umamiId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;

  return (
    <html lang={locale} className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          {t("common.skip")}
        </a>
        <I18nProvider locale={locale}>{children}</I18nProvider>
        <ServiceWorker />
        {umamiSrc && umamiId ? <Script src={umamiSrc} data-website-id={umamiId} strategy="afterInteractive" /> : null}
      </body>
    </html>
  );
}
