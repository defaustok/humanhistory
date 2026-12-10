import type { FeedItem, Interest } from "./api-types";
import { TOPICS } from "./catalog";
import { STORIES } from "./fixture/stories";
import type { Locale } from "./i18n";

/** The landing page's sample edition: three fixture stories in the visitor's language, timed against `now`. */
export type PreviewData = { interests: Interest[]; items: FeedItem[]; unread: Record<string, number>; now: number };

const MIN = 60_000;

const SAMPLE_SOURCES: Record<Locale, string[]> = {
  en: ["Wire service", "Policy outlet", "Daily newspaper"],
  ru: ["Информагентство", "Отраслевое издание", "Ежедневная газета"],
};

function topicInterest(id: number, key: string, locale: Locale, position: number): Interest {
  const topic = TOPICS.find((t) => t.key === key)!;
  return { id, kind: "topic", topic_key: key, label: topic.label[locale], position };
}

export function buildPreview(locale: Locale, now: number): PreviewData {
  const interests: Interest[] = [
    topicInterest(1, "ai", locale, 0),
    topicInterest(2, "science", locale, 1),
    topicInterest(3, "travel", locale, 2),
    topicInterest(4, "markets", locale, 3),
    { id: 5, kind: "custom", topic_key: null, label: locale === "ru" ? "Стартапы Киева" : "Kyiv startups", position: 4 },
  ];

  const picks: Array<{ key: string; interest: number; ago: number; top?: boolean; update?: boolean }> = [
    { key: "eu-ai-code", interest: 1, ago: 4 * MIN, top: true },
    { key: "fusion-milestone", interest: 2, ago: 38 * MIN },
    { key: "night-trains", interest: 3, ago: 2 * 60 * MIN, update: true },
  ];

  const items: FeedItem[] = picks.map((pick, index) => {
    const story = STORIES.find((s) => s.key === pick.key)!;
    const copy = story[locale];
    const interest = interests.find((i) => i.id === pick.interest)!;
    const created = new Date(now - pick.ago).toISOString();
    return {
      id: index + 1,
      story_id: index + 1,
      interest_id: interest.id,
      interest_label: interest.label,
      headline: copy.headline,
      body: copy.body,
      focus: copy.focus,
      priority: pick.top ? "top" : "normal",
      is_update: Boolean(pick.update),
      created_at: created,
      story_updated_at: created,
      // The sample stories are invented, so they are credited to generic source types, never to a real outlet.
      sources: SAMPLE_SOURCES[locale].slice(0, Math.max(1, story.sources.length)).map((name, i) => ({
        name,
        url: `#sample-source-${index}-${i}`,
        domain: "",
        lang: locale === "ru" ? "rus" : "eng",
      })),
      reaction: null,
      saved: false,
      seen: false,
    };
  });

  return { interests, items, unread: { all: 12, "1": 4, "2": 2, "3": 1, "4": 5 }, now };
}
