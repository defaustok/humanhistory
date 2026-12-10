"use client";

import { Check, Plus, X } from "@phosphor-icons/react/dist/ssr";
import { useEffect, useId, useRef, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import { api, redirectToSignIn } from "@/lib/api-client";
import type { Interest, Topic } from "@/lib/api-types";

export const MAX_INTERESTS = 20;

type Props = {
  open: boolean;
  topics: Topic[];
  interests: Interest[];
  onClose: () => void;
  onAdded: (interest: Interest) => void;
};

/** Pick a catalog topic or describe a custom interest. A native modal <dialog>: focus is trapped, Escape closes. */
export function AddInterestDialog({ open, topics, interests, onClose, onAdded }: Props) {
  const { t, locale } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const customId = useId();
  const full = interests.length >= MAX_INTERESTS;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const add = async (body: { kind: "topic"; topic_key: string } | { kind: "custom"; label: string }, key: string) => {
    if (busy || full) return;
    setBusy(key);
    setError(null);
    const result = await api<Interest>("POST", "me/interests", body);
    setBusy(null);
    if (result.ok) {
      onAdded(result.data);
      if (body.kind === "custom") setCustom("");
    } else if (result.error === "unauthorized") {
      redirectToSignIn();
    } else {
      setError(result.error === "limit" ? t("addInterest.limit") : t("common.error"));
    }
  };

  const followed = new Set(interests.filter((i) => i.topic_key).map((i) => i.topic_key));
  const label = custom.trim();

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="dialog-head">
        <h2 className="ui-heading" id={titleId}>
          {t("addInterest.title")}
        </h2>
        <button type="button" className="icon-btn" aria-label={t("common.close")} onClick={onClose}>
          <X size={16} weight="bold" />
        </button>
      </div>
      <div className="dialog-body">
        {full ? <p className="field-error">{t("addInterest.limit")}</p> : null}
        <div className="field">
          <span className="label" id={`${titleId}-topics`}>
            {t("addInterest.topics")}
          </span>
          <div className="chips" role="group" aria-labelledby={`${titleId}-topics`}>
            {topics.map((topic) => {
              const isFollowed = followed.has(topic.key);
              return (
                <button
                  key={topic.key}
                  type="button"
                  className="chip"
                  aria-pressed={isFollowed}
                  disabled={full && !isFollowed}
                  aria-busy={busy === topic.key || undefined}
                  onClick={() => {
                    if (!isFollowed) void add({ kind: "topic", topic_key: topic.key }, topic.key);
                  }}
                >
                  <InterestIcon topicKey={topic.key} size={12} />
                  {topic.label[locale]}
                  {busy === topic.key ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : isFollowed ? (
                    <Check size={12} weight="bold" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
        <form
          className="field"
          onSubmit={(event) => {
            event.preventDefault();
            if (label) void add({ kind: "custom", label: label.slice(0, 60) }, "custom");
          }}
        >
          <label className="label" htmlFor={customId}>
            {t("addInterest.custom")}
          </label>
          <div className="inline-form">
            <input
              id={customId}
              className="input"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={t("onboarding.interests.customPlaceholder")}
              maxLength={60}
              autoComplete="off"
              disabled={full}
            />
            <button type="submit" className="btn btn-secondary" disabled={!label || full || busy !== null}>
              {busy === "custom" ? <span className="spinner" aria-hidden="true" /> : <Plus size={14} weight="bold" aria-hidden="true" />}
              {t("onboarding.interests.add")}
            </button>
          </div>
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </div>
    </dialog>
  );
}
