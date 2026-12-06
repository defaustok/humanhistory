import { SITE_URL } from "@/lib/api";
import type { Day } from "@/lib/types";

/** Structured data for search engines: the essay as an Article. */
export function DayJsonLd({ day }: { day: Day }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: day.title,
    description: day.summary,
    datePublished: day.published_at,
    dateCreated: day.date,
    keywords: day.tags.join(", "),
    url: `${SITE_URL}/${day.date}`,
    author: { "@type": "Organization", name: "HumanHistory" },
    publisher: { "@type": "Organization", name: "HumanHistory" },
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
