"use client";

import { CaretDown, Clock, Minus, TrendDown, TrendUp } from "@phosphor-icons/react/dist/ssr";
import { useId, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import type { Briefing, BriefingStory, Interest, Trend } from "@/lib/api-types";
import { fullDate, timeAgo } from "@/lib/format";
import { useDeep } from "@/lib/feed/useDeep";

import { storyAnchor } from "./StoryCard";

/** Briefings refresh every few hours at most: switching tabs within 5 minutes reuses the last one. */
const BRIEFING_MAX_AGE_MS = 5 * 60_000;
const WEEK_MS = 7 * 24 * 60 * 60_000;

type Props = {
  interest: Interest;
  now: number;
  /** Cards in the list: a cited story links to the reader's card only when it is on screen. */
  cardIds: ReadonlySet<number>;
  onStory: (itemId: number) => void;
};

const TREND: Record<Trend, { Icon: typeof TrendUp; accent: string }> = {
  rising: { Icon: TrendUp, accent: "glyph-orange" },
  steady: { Icon: Minus, accent: "glyph-ink" },
  easing: { Icon: TrendDown, accent: "glyph-green" },
};

/**
 * "Where things stand" at the top of an interest tab (GET /v1/interests/{id}/briefing). Compact by
 * default: the summary and the forces' titles; "More" opens the explanations, cited stories, what
 * changed and what to watch. Hidden on 204 (not enough news) and when the interest is gone.
 * Key it by the interest.
 */
export function BriefingPanel({ interest, now, cardIds, onStory }: Props) {
  const { t, locale } = useI18n();
  const { state, retry } = useDeep<Briefing>(`interests/${interest.id}/briefing`, BRIEFING_MAX_AGE_MS);
  const [more, setMore] = useState(false);
  const id = useId();
  const titleId = `${id}-t`;
  const bodyId = `${id}-b`;

  if (state.status === "loading" || state.status === "empty") return null;
  if (state.status === "error" && state.code === "not_found") return null;

  const briefing = state.status === "ready" ? state.data : null;
  const age = briefing ? now - Date.parse(briefing.updated_at) : 0;
  const updated = !briefing
    ? null
    : age < 60_000
      ? t("briefing.updatedNow")
      : age < WEEK_MS
        ? t("briefing.updated", { time: timeAgo(briefing.updated_at, now, locale) })
        : fullDate(briefing.updated_at, locale);

  return (
    <section className="brief" aria-labelledby={titleId} aria-busy={state.status === "preparing" || undefined}>
      <div className="brief-head">
        <h2 className="brief-title" id={titleId}>
          {t("briefing.title")}
          <span className="brief-interest"> · {interest.label}</span>
        </h2>
        {briefing && updated ? (
          <time className="brief-time mono" dateTime={briefing.updated_at} title={fullDate(briefing.updated_at, locale)}>
            {updated}
          </time>
        ) : null}
      </div>

      {briefing ? (
        <>
          <p className="brief-summary">{briefing.summary}</p>
          <div id={bodyId} className="brief-body">
            <ol className="forces">
              {briefing.forces.map((force, index) => {
                const { Icon, accent } = TREND[force.trend];
                return (
                  <li key={index} className="force">
                    <div className="force-head">
                      <span className={`glyph ${accent}`}>
                        <Icon size={12} weight="fill" aria-hidden="true" />
                        <span className="sr-only">{t(`briefing.trend.${force.trend}`)}:</span>
                      </span>
                      <span className="force-title">{force.title}</span>
                      {more ? null : (
                        <span className="force-count mono" title={t("briefing.stories", { n: force.stories.length })}>
                          <span aria-hidden="true">{force.stories.length}</span>
                          <span className="sr-only">({t("briefing.stories", { n: force.stories.length })})</span>
                        </span>
                      )}
                    </div>
                    {more ? (
                      <div className="force-more">
                        <p>{force.explanation}</p>
                        <ul className="force-stories" aria-label={t("briefing.stories", { n: force.stories.length })}>
                          {force.stories.map((story) => (
                            <li key={story.story_id}>
                              <StoryLink story={story} cardIds={cardIds} onStory={onStory} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            {more && (briefing.changed.length || briefing.watch.length) ? (
              <div className="brief-lists">
                <BriefList label={t("briefing.changed")} items={briefing.changed} />
                <BriefList label={t("briefing.watch")} items={briefing.watch} />
              </div>
            ) : null}
          </div>
          <button type="button" className="btn btn-ghost btn-sm brief-more" aria-expanded={more} aria-controls={bodyId} onClick={() => setMore((m) => !m)}>
            {more ? t("briefing.less") : t("briefing.more")}
            <CaretDown size={12} weight="bold" className="explain-caret" aria-hidden="true" />
          </button>
        </>
      ) : state.status === "preparing" ? (
        <div className="ex-state" role="status">
          <span className="ex-progress" aria-hidden="true">
            <span />
          </span>
          <p className="ex-state-title">{t("briefing.preparing")}</p>
        </div>
      ) : state.status === "deferred" ? (
        <div className="ex-state" role="status">
          <p className="ex-state-title">
            <Clock size={14} weight="fill" className="ex-state-icon" aria-hidden="true" />
            {t("briefing.deferred")}
          </p>
        </div>
      ) : (
        <div className="ex-state ex-state-row" role="status">
          <p className="ex-state-title">
            <span className="dot dot-red" aria-hidden="true" />
            {t("briefing.error")}
          </p>
          <button type="button" className="link-btn" onClick={retry}>
            {t("common.retry")}
          </button>
        </div>
      )}
    </section>
  );
}

/** A cited story: a link that scrolls to the reader's card when it is in the list, plain text otherwise. */
function StoryLink({ story, cardIds, onStory }: { story: BriefingStory } & Pick<Props, "cardIds" | "onStory">) {
  const itemId = story.item_id;
  if (itemId === null || !cardIds.has(itemId)) return <span className="force-story">{story.headline}</span>;
  return (
    <a
      className="force-story force-link"
      href={`#${storyAnchor(itemId)}`}
      onClick={(event) => {
        event.preventDefault();
        onStory(itemId);
      }}
    >
      {story.headline}
    </a>
  );
}

function BriefList({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="brief-list">
      <h3 className="ex-label mono">{label}</h3>
      <ul className="ex-list">
        {items.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
