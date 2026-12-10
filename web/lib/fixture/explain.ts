import type { Explainer, NextStep, Source } from "@/lib/api-types";
import type { Locale } from "@/lib/i18n";

import { EXPLAINERS, type ExplainerCopy } from "./explainers";
import type { SampleNext, SampleStory } from "./stories";

export type ExplainableStory = Pick<SampleStory, "key" | "en" | "ru" | "update">;

/** The card's consequences: the fixture's `who` belongs to the explainer only. */
export function cardNext(next: SampleNext[]): NextStep[] {
  return next.map(({ text, horizon, likelihood }) => ({ text, horizon, likelihood }));
}

/** A hand-written explainer when there is one, otherwise one derived from the card copy (as Go does from triage). */
function explainerCopy(story: ExplainableStory, lang: Locale): ExplainerCopy {
  const written = EXPLAINERS[story.key]?.[lang];
  if (written) return written;
  const copy = story[lang];
  return {
    what_happened: copy.facts,
    why_it_matters: copy.why,
    consequences: copy.next,
    context: [],
    terms: [],
    watch: [],
    unclear: [],
    what_changed: null,
  };
}

/** The `Explainer` for a fixture story in one language. `what_changed` is set only for update cards. */
export function sampleExplainer(
  story: ExplainableStory,
  lang: Locale,
  meta: { item_id: number; story_id: number; is_update: boolean; sources: Source[]; source_count: number; updated_at: string },
): Explainer {
  const deep = explainerCopy(story, lang);
  const whatChanged = meta.is_update ? (deep.what_changed ?? story.update?.[lang] ?? null) : null;
  return {
    item_id: meta.item_id,
    story_id: meta.story_id,
    version: whatChanged ? 2 : 1,
    headline: story[lang].headline,
    ...deep,
    what_changed: whatChanged,
    sources: meta.sources.slice(0, 6),
    source_count: meta.source_count,
    updated_at: meta.updated_at,
  };
}
