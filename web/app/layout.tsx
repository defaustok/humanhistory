import type { Metadata, Viewport } from "next";
import { Geist, Literata } from "next/font/google";
import Script from "next/script";

import { Chronicle } from "@/components/Chronicle";
import { Footer } from "@/components/Footer";
import { getIndex, SITE_URL } from "@/lib/api";
import { INTRO_SCRIPT } from "@/lib/intro-script";

import "./globals.css";

// UI face: the date, numbers, labels and meta line (tabular lining figures).
const ui = Geist({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

// Text face: the essay and its title. Optical sizing gives the title a display cut.
const body = Literata({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-body",
  display: "swap",
});

const DESCRIPTION =
  "Every day an artificial intelligence reads the world's public record and writes one page in the history of humanity.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "HumanHistory", template: "%s — HumanHistory" },
  description: DESCRIPTION,
  applicationName: "HumanHistory",
  openGraph: { siteName: "HumanHistory", type: "article", locale: "en_US", description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0f10" },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const index = await getIndex();
  const umamiSrc = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const umamiId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;

  return (
    // data-intro is set before hydration by the inline script, so React is told not to compare it.
    <html lang="en" className={`${ui.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        {/* Decides before first paint whether the first-load intro plays (see lib/intro.ts). */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      </head>
      <body>
        <Chronicle index={index}>
          {children}
          <Footer />
        </Chronicle>
        {umamiSrc && umamiId ? <Script src={umamiSrc} data-website-id={umamiId} strategy="afterInteractive" /> : null}
      </body>
    </html>
  );
}
