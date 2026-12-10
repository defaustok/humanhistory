"use client";

import { ArrowUp, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { useId, useState } from "react";

import { useI18n } from "@/components/I18nProvider";
import { useToast } from "@/components/Toast";
import { api, redirectToSignIn } from "@/lib/api-client";
import { track } from "@/lib/analytics";

/** "More AI startups, less crypto…": a plain-words nudge that lands in the memo (POST /v1/me/tune). */
export function TuneBox() {
  const { t } = useI18n();
  const toast = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const id = useId();
  const trimmed = text.trim();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed || sending) return;
    setSending(true);
    const result = await api("POST", "me/tune", { text: trimmed.slice(0, 300) });
    setSending(false);
    if (result.ok) {
      setText("");
      toast({ message: t("tune.sent") });
      track("tune");
    } else if (result.error === "unauthorized") {
      redirectToSignIn();
    } else {
      toast({ message: t("common.error") });
    }
  };

  return (
    <form className="tune" onSubmit={submit} aria-label={t("tune.title")}>
      <label htmlFor={id}>
        <Sparkle size={16} weight="fill" aria-hidden="true" />
        <span className="sr-only">{t("tune.label")}</span>
      </label>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("tune.placeholder")}
        maxLength={300}
        autoComplete="off"
        enterKeyHint="send"
        disabled={sending}
      />
      <button type="submit" className="btn btn-primary btn-sm" disabled={!trimmed || sending} aria-label={t("tune.submit")}>
        {sending ? <span className="spinner" aria-hidden="true" /> : <ArrowUp size={14} weight="bold" aria-hidden="true" />}
      </button>
    </form>
  );
}
