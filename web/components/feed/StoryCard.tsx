"use client";

import {
  BookmarkSimple,
  BookOpenText,
  CaretDown,
  EyeSlash,
  Sparkle,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "@phosphor-icons/react/dist/ssr";
import { memo, useEffect, useId, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import type { DislikeReason, Explainer as ExplainerData, FeedItem, Reaction } from "@/lib/api-types";
import { fullDate, timeAgo } from "@/lib/format";
import { useReducedMotion } from "@/lib/useReducedMotion";

import { DislikeMenu } from "./DislikeMenu";
import { Explainer } from "./Explainer";
import { Favicon } from "./Favicon";
import { NextRows } from "./NextRows";

export type StoryCardHandlers = {
  onReact: (item: FeedItem, reaction: Reaction, reason?: DislikeReason) => void;
  onSave: (item: FeedItem, saved: boolean) => void;
  onHide: (item: FeedItem) => void;
  /** The explainer opened or closed. */
  onExpand: (item: FeedItem, expanded: boolean) => void;
  onSourceClick: (item: FeedItem, url: string) => void;
};

type Props = {
  item: FeedItem;
  /** The interest's catalog topic, for its icon and accent (null for custom or general stories). */
  topicKey: string | null;
  now: number;
  handlers: StoryCardHandlers;
  isNew?: boolean;
  /** Briefly ring the card (a briefing link brought the reader here). */
  flash?: boolean;
  /** A sample card (landing, onboarding): sources aren't links, and only a given `explainer` opens. */
  preview?: boolean;
  /** A static explainer for a sample card. */
  explainer?: ExplainerData;
  defaultOpen?: boolean;
  headingLevel?: 2 | 3;
  articleRef?: React.RefCallback<HTMLElement>;
};

/** The DOM id of an item's card: briefing links point at it. */
export function storyAnchor(id: number): string {
  return `story-${id}`;
}

function StoryCardImpl({ item, topicKey, now, handlers, isNew, flash, preview, explainer, defaultOpen = false, articleRef, headingLevel = 2 }: Props) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(defaultOpen);
  const [menuOpen, setMenuOpen] = useState(false);
  const dislikeRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const headlineId = `${id}-h`;
  const explainerId = `${id}-x`;
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const explainable = !preview || Boolean(explainer);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!dislikeRef.current?.parentElement?.contains(target)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [menuOpen]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    handlers.onExpand(item, next);
  };

  // Closing from the end of a long explainer: back to the toggle, which may be off screen by now.
  const close = () => {
    setOpen(false);
    handlers.onExpand(item, false);
    const button = toggleRef.current;
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  };

  const label = item.interest_label || t("card.general");
  // The story's own clock (its latest reporting), not when this card was written.
  const storyTime = item.story_updated_at || item.created_at;
  const time = timeAgo(storyTime, now, locale);
  const liked = item.reaction === "like";
  const disliked = item.reaction === "dislike";
  const changed = item.is_update && item.what_changed ? item.what_changed : null;
  const outlets = Math.max(item.source_count, item.sources.length);

  return (
    <article
      ref={articleRef}
      id={storyAnchor(item.id)}
      className="card"
      data-id={item.id}
      data-new={isNew ? "true" : undefined}
      data-flash={flash ? "true" : undefined}
      data-priority={item.priority === "top" ? "top" : undefined}
      aria-labelledby={headlineId}
    >
      <div className="card-meta">
        <span className="card-tag">
          {item.interest_label ? (
            <InterestIcon topicKey={topicKey} label={item.interest_label} size={12} />
          ) : (
            <span className="glyph glyph-ink" aria-hidden="true">
              <Star size={12} weight="fill" />
            </span>
          )}
          <span>{label}</span>
        </span>
        <span className="card-sep" aria-hidden="true">
          ·
        </span>
        <time className="card-time mono" dateTime={storyTime} title={fullDate(storyTime, locale)}>
          {time}
        </time>
        {item.is_update ? (
          <span className="card-badge">
            <span className="dot dot-green" aria-hidden="true" />
            {t("card.update")}
          </span>
        ) : null}
        {item.priority === "top" ? (
          <span className="card-badge card-badge-top">
            <Star size={12} weight="fill" color="var(--orange)" aria-hidden="true" />
            {t("card.top")}
          </span>
        ) : null}
      </div>

      <Heading className="card-headline" id={headlineId}>
        {explainable ? (
          <button type="button" onClick={toggle} aria-expanded={open} aria-controls={open ? explainerId : undefined}>
            {item.headline}
          </button>
        ) : (
          item.headline
        )}
      </Heading>

      {changed ? (
        <div className="card-changed">
          <span className="card-label mono">
            <span className="dot dot-green" aria-hidden="true" />
            {t("card.whatChanged")}
          </span>
          <p>{changed}</p>
        </div>
      ) : (
        <p className="card-bottom">{item.bottom_line}</p>
      )}

      {item.for_you ? (
        <p className="card-focus">
          <Sparkle size={14} weight="fill" aria-hidden="true" />
          <span>
            <strong>{t("card.forYou")}</strong> {item.for_you}
          </span>
        </p>
      ) : null}

      <NextRows items={item.next} label={t("card.next")} />

      <div className="card-foot">
        {explainable ? (
          <button
            ref={toggleRef}
            type="button"
            className="btn btn-secondary btn-sm explain-btn"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={open ? explainerId : undefined}
          >
            <BookOpenText size={14} weight="fill" aria-hidden="true" />
            {t("card.explain")}
            <CaretDown size={12} weight="bold" className="explain-caret" aria-hidden="true" />
          </button>
        ) : null}

        <span className="outlets" title={item.sources.map((s) => s.name || s.domain).join(", ")}>
          <span className="outlet-icons" aria-hidden="true">
            {item.sources.slice(0, 3).map((source, index) => (
              <Favicon key={`${index}-${source.url}`} domain={source.domain} name={source.name} letter={preview} />
            ))}
          </span>
          <span className="mono">{t("card.outlets", { n: outlets })}</span>
        </span>

        <div className="actions" role="group" aria-label={t("card.actions")}>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("card.like")}
            aria-pressed={liked}
            title={t("card.like")}
            onClick={() => handlers.onReact(item, liked ? null : "like")}
          >
            <ThumbsUp size={16} weight={liked ? "fill" : "regular"} />
          </button>
          <button
            ref={dislikeRef}
            type="button"
            className="icon-btn"
            aria-label={t("card.dislike")}
            aria-pressed={disliked}
            aria-haspopup={disliked ? undefined : "menu"}
            aria-expanded={disliked ? undefined : menuOpen}
            title={t("card.dislike")}
            onClick={() => {
              if (disliked) handlers.onReact(item, null);
              else setMenuOpen((isOpen) => !isOpen);
            }}
          >
            <ThumbsDown size={16} weight={disliked ? "fill" : "regular"} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={item.saved ? t("card.unsave") : t("card.save")}
            aria-pressed={item.saved}
            title={item.saved ? t("card.unsave") : t("card.save")}
            onClick={() => handlers.onSave(item, !item.saved)}
          >
            <BookmarkSimple size={16} weight={item.saved ? "fill" : "regular"} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("card.hide")}
            title={t("card.hide")}
            onClick={() => handlers.onHide(item)}
          >
            <EyeSlash size={16} />
          </button>
          {menuOpen ? (
            <DislikeMenu
              onPick={(reason) => {
                setMenuOpen(false);
                dislikeRef.current?.focus();
                handlers.onReact(item, "dislike", reason);
              }}
              onClose={() => {
                setMenuOpen(false);
                dislikeRef.current?.focus();
              }}
            />
          ) : null}
        </div>
      </div>

      {open ? (
        <Explainer
          id={explainerId}
          item={item}
          data={explainer}
          headingLevel={headingLevel === 3 ? 4 : 3}
          onSourceClick={(url) => handlers.onSourceClick(item, url)}
          onClose={close}
        />
      ) : null}
    </article>
  );
}

export const StoryCard = memo(StoryCardImpl);
