"use client";

import { useId, useLayoutEffect, useRef } from "react";

import { useI18n } from "@/components/I18nProvider";
import type { DislikeReason } from "@/lib/api-types";
import type { MessageKey } from "@/lib/i18n";

const REASONS: Array<{ key: DislikeReason; label: MessageKey }> = [
  { key: "topic", label: "card.reason.topic" },
  { key: "source", label: "card.reason.source" },
  { key: "story", label: "card.reason.story" },
  { key: "country", label: "card.reason.country" },
  { key: "other", label: "card.reason.other" },
];

/** The "what's wrong with it?" menu: arrow keys move, Escape and Tab close, focus starts on the first reason. */
export function DislikeMenu({ onPick, onClose }: { onPick: (reason: DislikeReason) => void; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Before paint: open upward when the viewport has no room below but does above, then focus the first reason.
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const box = menu.getBoundingClientRect();
    const anchorTop = menu.parentElement?.getBoundingClientRect().top ?? 0;
    const gap = 8;
    if (box.bottom > window.innerHeight - gap && anchorTop - 6 - box.height > gap) {
      menu.dataset.placement = "top";
    }
    menu.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div ref={ref} className="menu" role="menu" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <div className="menu-title" id={titleId}>
        {t("card.dislike.title")}
      </div>
      {REASONS.map((reason) => (
        <button key={reason.key} type="button" role="menuitem" className="menu-item" onClick={() => onPick(reason.key)}>
          {t(reason.label)}
        </button>
      ))}
    </div>
  );
}
