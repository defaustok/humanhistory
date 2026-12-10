"use client";

import {
  BookmarkSimple,
  EyeSlash,
  Sparkle,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "@phosphor-icons/react/dist/ssr";
import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import type { DislikeReason, FeedItem, Reaction } from "@/lib/api-types";
import { faviconUrl, fullDate, paragraphs, timeAgo } from "@/lib/format";

import { DislikeMenu } from "./DislikeMenu";

export type StoryCardHandlers = {
  onReact: (item: FeedItem, reaction: Reaction, reason?: DislikeReason) => void;
  onSave: (item: FeedItem, saved: boolean) => void;
  onHide: (item: FeedItem) => void;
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
  /** The landing page's live preview: sources aren't links. */
  preview?: boolean;
  headingLevel?: 2 | 3;
  articleRef?: React.RefCallback<HTMLElement>;
};

function Favicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="favicon favicon-letter" aria-hidden="true">
        {domain.replace(/^www\./, "").charAt(0)}
      </span>
    );
  }
  return (
    // A 14px third-party favicon: next/image would add a round trip through the optimizer for nothing.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="favicon"
      src={faviconUrl(domain)}
      alt=""
      width={14}
      height={14}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function StoryCardImpl({ item, topicKey, now, handlers, isNew, preview, articleRef, headingLevel = 2 }: Props) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dislikeRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const headlineId = `${id}-h`;
  const bodyId = `${id}-b`;
  const parts = paragraphs(item.body);
  const Heading = headingLevel === 3 ? "h3" : "h2";

  // "Read more" only when the 3-line clamp actually hides text.
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || expanded) return;
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded, item.body]);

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
    const next = !expanded;
    setExpanded(next);
    handlers.onExpand(item, next);
  };

  const label = item.interest_label || t("card.general");
  // The story's own clock (its latest reporting), not when this card was written.
  const storyTime = item.story_updated_at || item.created_at;
  const time = timeAgo(storyTime, now, locale);
  const liked = item.reaction === "like";
  const disliked = item.reaction === "dislike";

  return (
    <article
      ref={articleRef}
      className="card"
      data-id={item.id}
      data-new={isNew ? "true" : undefined}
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
        <button type="button" onClick={toggle} aria-expanded={expanded} aria-controls={bodyId}>
          {item.headline}
        </button>
      </Heading>

      {item.focus ? (
        <p className="card-focus">
          <Sparkle size={14} weight="fill" aria-hidden="true" />
          <span>
            <strong>{t("card.forYou")}</strong> {item.focus}
          </span>
        </p>
      ) : null}

      <div
        ref={bodyRef}
        id={bodyId}
        className="card-body"
        data-expanded={expanded ? "true" : "false"}
        onClick={expanded ? undefined : toggle}
      >
        {parts.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {clamped || expanded ? (
        <button type="button" className="card-more" onClick={toggle} aria-expanded={expanded} aria-controls={bodyId}>
          {expanded ? t("card.less") : t("card.more")}
        </button>
      ) : null}

      <div className="card-foot">
        <ul className="sources" aria-label={t("card.sources")}>
          {item.sources.slice(0, 4).map((source, index) => (
            <li key={`${index}-${source.url}`}>
              {preview ? (
                // The landing sample names no real outlet, so it shows a letter, not a fetched favicon.
                <span className="source">
                  <span className="favicon favicon-letter" aria-hidden="true">
                    {source.name.charAt(0)}
                  </span>
                  <span>{source.name}</span>
                </span>
              ) : (
                <a
                  className="source"
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={source.domain}
                  onClick={() => handlers.onSourceClick(item, source.url)}
                >
                  <Favicon domain={source.domain} />
                  <span>{source.name || source.domain}</span>
                  <span className="sr-only">({t("card.opensNewTab")})</span>
                </a>
              )}
            </li>
          ))}
        </ul>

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
              else setMenuOpen((open) => !open);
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
    </article>
  );
}

export const StoryCard = memo(StoryCardImpl);
