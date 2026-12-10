"use client";

import { ArrowCounterClockwise, PencilSimple } from "@phosphor-icons/react/dist/ssr";
import { useId, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { useToast } from "@/components/Toast";
import { api, redirectToSignIn } from "@/lib/api-client";
import { fullDate } from "@/lib/format";

const MAX = 1500;

/** The memo Glyphier distils from reactions: read it, edit it (the edit sticks), or reset it. */
export function MemoEditor({ memo: initialMemo, updatedAt: initialUpdatedAt }: { memo: string; updatedAt: string | null }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [memo, setMemo] = useState(initialMemo);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [mode, setMode] = useState<"view" | "edit" | "confirmReset">("view");
  const [draft, setDraft] = useState(initialMemo);
  const [busy, setBusy] = useState(false);
  const fieldId = useId();
  const countId = useId();

  const failed = (error: string) => {
    if (error === "unauthorized") redirectToSignIn();
    else toast({ message: t("common.error") });
  };

  const save = async () => {
    setBusy(true);
    const text = draft.trim().slice(0, MAX);
    const result = await api("PUT", "me/memo", { memo: text });
    setBusy(false);
    if (!result.ok) return failed(result.error);
    setMemo(text);
    setUpdatedAt(new Date().toISOString());
    setMode("view");
    toast({ message: t("common.saved") });
  };

  const reset = async () => {
    setBusy(true);
    const result = await api("DELETE", "me/memo");
    setBusy(false);
    if (!result.ok) return failed(result.error);
    setMemo("");
    setDraft("");
    setUpdatedAt(null);
    setMode("view");
  };

  if (mode === "edit") {
    return (
      <form
        className="field"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="label" htmlFor={fieldId}>
          {t("settings.memo.label")}
        </label>
        <textarea
          id={fieldId}
          className="textarea"
          rows={7}
          maxLength={MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-describedby={countId}
          disabled={busy}
          lang="en"
          autoFocus
        />
        <span className="hint mono" id={countId}>
          {t("settings.memo.chars", { n: draft.length })}
        </span>
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : null}
            {busy ? t("common.saving") : t("common.save")}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setDraft(memo);
              setMode("view");
            }}
            disabled={busy}
          >
            {t("common.cancel")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="stack stack-sm">
      <p className="memo-view" data-empty={memo ? undefined : "true"} lang={memo ? "en" : undefined}>
        {memo || t("settings.memo.empty")}
      </p>
      {updatedAt ? <span className="hint">{t("settings.memo.updated", { date: fullDate(updatedAt, locale) })}</span> : null}
      {mode === "confirmReset" ? (
        <div className="notice" role="alert">
          <div className="stack stack-sm">
            <span>{t("settings.memo.resetConfirm")}</span>
            <div className="btn-row">
              <button type="button" className="btn btn-danger btn-sm" onClick={() => void reset()} disabled={busy}>
                {busy ? <span className="spinner" aria-hidden="true" /> : null}
                {t("settings.memo.reset")}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("view")} disabled={busy}>
                {t("common.cancel")}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setDraft(memo);
              setMode("edit");
            }}
          >
            <PencilSimple size={14} weight="fill" aria-hidden="true" />
            {t("settings.memo.edit")}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("confirmReset")} disabled={!memo}>
            <ArrowCounterClockwise size={14} weight="bold" aria-hidden="true" />
            {t("settings.memo.reset")}
          </button>
        </div>
      )}
    </div>
  );
}
