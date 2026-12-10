"use client";

import { CaretDown, CaretUp, DotsSixVertical, Plus, Trash } from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";

import { AddInterestDialog, MAX_INTERESTS } from "@/components/feed/AddInterestDialog";
import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import { useToast } from "@/components/Toast";
import { api, redirectToSignIn } from "@/lib/api-client";
import type { Interest, Topic } from "@/lib/api-types";

function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/** Reorder by dragging the handle or with the arrow buttons; the order sets the feed's rail. */
export function InterestsEditor({
  interests,
  setInterests,
  topics,
}: {
  interests: Interest[];
  setInterests: React.Dispatch<React.SetStateAction<Interest[]>>;
  topics: Topic[];
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const failed = (error: string) => {
    if (error === "unauthorized") redirectToSignIn();
    else toast({ message: t("common.error") });
  };

  const reorder = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= interests.length) return;
    const previous = interests;
    const next = move(interests, from, to);
    setInterests(next);
    setAnnounce(`${next[to]!.label}: ${to + 1} / ${next.length}`);
    const result = await api("PUT", "me/interests/order", { ids: next.map((i) => i.id) });
    if (!result.ok) {
      setInterests(previous);
      failed(result.error);
    }
  };

  const remove = async (interest: Interest) => {
    const previous = interests;
    setInterests((list) => list.filter((i) => i.id !== interest.id));
    const result = await api("DELETE", `me/interests/${interest.id}`);
    if (!result.ok) {
      setInterests(previous);
      failed(result.error);
    }
  };

  return (
    <>
      {interests.length === 0 ? (
        <p className="memo-view" data-empty="true">
          {t("settings.interests.empty")}
        </p>
      ) : (
        <ol className="interest-list">
          {interests.map((interest, index) => (
            <li
              key={interest.id}
              className="interest-item"
              data-dragging={dragging === index ? "true" : undefined}
              data-over={over === index && dragging !== null && dragging !== index ? "true" : undefined}
              onDragOver={(event) => {
                if (dragging === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setOver(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging !== null) void reorder(dragging, index);
                setDragging(null);
                setOver(null);
              }}
            >
              <span
                className="drag-handle icon-btn"
                draggable
                aria-hidden="true"
                title={t("settings.reorder", { label: interest.label })}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(interest.id));
                  setDragging(index);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setOver(null);
                }}
              >
                <DotsSixVertical size={16} weight="bold" />
              </span>
              <InterestIcon topicKey={interest.topic_key} label={interest.label} size={12} />
              <span className="interest-label">{interest.label}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t("settings.moveUp", { label: interest.label })}
                disabled={index === 0}
                onClick={() => void reorder(index, index - 1)}
              >
                <CaretUp size={14} weight="bold" />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={t("settings.moveDown", { label: interest.label })}
                disabled={index === interests.length - 1}
                onClick={() => void reorder(index, index + 1)}
              >
                <CaretDown size={14} weight="bold" />
              </button>
              <button type="button" className="icon-btn icon-btn-danger" aria-label={t("settings.remove", { label: interest.label })} onClick={() => void remove(interest)}>
                <Trash size={14} weight="fill" />
              </button>
            </li>
          ))}
        </ol>
      )}
      <span className="sr-only" role="status">
        {announce}
      </span>
      <button type="button" className="btn btn-secondary" onClick={() => setAddOpen(true)} disabled={interests.length >= MAX_INTERESTS}>
        <Plus size={14} weight="bold" aria-hidden="true" />
        {t("feed.addInterest")}
      </button>
      <AddInterestDialog
        open={addOpen}
        topics={topics}
        interests={interests}
        onClose={() => setAddOpen(false)}
        onAdded={(interest) => {
          setInterests((list) => (list.some((i) => i.id === interest.id) ? list : [...list, interest]));
          toast({ message: t("addInterest.added", { label: interest.label }) });
        }}
      />
    </>
  );
}
