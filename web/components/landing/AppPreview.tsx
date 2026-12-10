"use client";

import { House } from "@phosphor-icons/react/dist/ssr";
import { useMemo, useState } from "react";

import { StoryCard, type StoryCardHandlers } from "@/components/feed/StoryCard";
import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import { Sidebar } from "@/components/shell/AppShell";
import type { FeedFilter, FeedItem } from "@/lib/api-types";
import { BRAND_DOMAIN } from "@/lib/brand";
import type { PreviewData } from "@/lib/landing-preview";

/**
 * The landing page's framed app: the real sidebar and story cards on sample data, the first card's
 * explainer open. Rows filter, explainers open and close, cards react, nothing leaves the page.
 */
export function AppPreview({ data }: { data: PreviewData }) {
  const { t } = useI18n();
  const [items, setItems] = useState(data.items);
  const [filter, setFilter] = useState<FeedFilter>("all");

  const handlers = useMemo<StoryCardHandlers>(() => {
    const patch = (id: number, change: Partial<FeedItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...change } : i)));
    return {
      onReact: (item, reaction) => patch(item.id, { reaction }),
      onSave: (item, saved) => patch(item.id, { saved }),
      onHide: (item) => setItems((list) => list.filter((i) => i.id !== item.id)),
      onExpand: () => {},
      onSourceClick: () => {},
    };
  }, []);

  const visible = items.filter((i) => (filter === "all" ? true : filter === "saved" ? i.saved : i.interest_id === filter));
  const current = typeof filter === "number" ? data.interests.find((i) => i.id === filter) : undefined;
  const title = filter === "all" ? t("feed.forYou") : filter === "saved" ? t("feed.saved") : current?.label;

  return (
    <figure className="app-frame" aria-label={t("landing.preview.label")}>
      <div className="app-frame-chrome" aria-hidden="true">
        <span className="app-frame-dot" style={{ background: "#ff5f57" }} />
        <span className="app-frame-dot" style={{ background: "#febc2e" }} />
        <span className="app-frame-dot" style={{ background: "#28c840" }} />
        <span className="app-frame-title mono">{BRAND_DOMAIN}/feed</span>
      </div>
      <div className="app-frame-body">
        <Sidebar
          active={filter}
          interests={data.interests}
          unread={data.unread}
          email="you@example.com"
          onNavigate={setFilter}
          onAddInterest={() => {}}
          className="sidebar"
          preview
        />
        <div className="app-frame-feed">
          <div className="feed-list">
            <div className="feed-title" style={{ minHeight: 40 }}>
              {current ? (
                <InterestIcon topicKey={current.topic_key} label={current.label} />
              ) : (
                <span className="glyph glyph-ink" aria-hidden="true">
                  <House size={13} weight="fill" />
                </span>
              )}
              <span className="ui-heading">{title}</span>
            </div>
            {visible.length ? (
              visible.map((item) => (
                <StoryCard
                  key={item.id}
                  item={item}
                  topicKey={data.interests.find((i) => i.id === item.interest_id)?.topic_key ?? null}
                  now={data.now}
                  handlers={handlers}
                  preview
                  explainer={data.explainers[item.id]}
                  defaultOpen={item.id === data.openId}
                  headingLevel={3}
                />
              ))
            ) : (
              <div className="state">
                <p>{filter === "saved" ? t("feed.emptySaved.body") : t("feed.empty.body")}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </figure>
  );
}
