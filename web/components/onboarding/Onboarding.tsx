"use client";

import { ArrowLeft, ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Brand } from "@/components/BrandMark";
import { I18nProvider, useI18n } from "@/components/I18nProvider";
import { MAX_INTERESTS } from "@/components/feed/AddInterestDialog";
import { track } from "@/lib/analytics";
import { api, redirectToSignIn, reloadTo } from "@/lib/api-client";
import type { Catalog, Interest, Me, StyleKey } from "@/lib/api-types";
import { BRAND } from "@/lib/brand";
import { uiLocaleOf } from "@/lib/i18n";

import { CountryPicker, InterestPicker, LanguagePicker, StylePicker } from "./pickers";

const STEPS = 4;
const MIN_INTERESTS = 3;

type Props = { me: Me; catalog: Catalog; initialLanguage: string; initialCountry: string; now: number };

type Draft = {
  language: string;
  country: string;
  topics: string[];
  custom: string[];
  style: StyleKey;
};

/** Four steps: language, country, interests, style. The UI switches to Russian as soon as Russian is picked. */
export function Onboarding({ me, catalog, initialLanguage, initialCountry, now }: Props) {
  const [draft, setDraft] = useState<Draft>(() => ({
    language: me.profile?.language ?? initialLanguage,
    country: me.profile?.country ?? initialCountry,
    topics: me.interests.filter((i) => i.kind === "topic" && i.topic_key).map((i) => i.topic_key!),
    custom: me.interests.filter((i) => i.kind === "custom").map((i) => i.label),
    style: me.profile?.style ?? "brief",
  }));
  const locale = uiLocaleOf(draft.language);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <I18nProvider locale={locale}>
      <Steps me={me} catalog={catalog} draft={draft} setDraft={setDraft} now={now} />
    </I18nProvider>
  );
}

function Steps({
  me,
  catalog,
  draft,
  setDraft,
  now,
}: {
  me: Me;
  catalog: Catalog;
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  now: number;
}) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const total = draft.topics.length + draft.custom.length;

  // Move focus to the new step's heading so screen readers hear where they are.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const canContinue = step !== 2 || total >= MIN_INTERESTS;

  const finish = async () => {
    setBusy(true);
    setError(null);
    const fail = (code: string) => {
      setBusy(false);
      if (code === "unauthorized") redirectToSignIn();
      else setError(code === "limit" ? t("addInterest.limit") : t("common.error"));
    };

    // The language first, so topic interests come back labelled in it.
    const profile = await api("PUT", "me/profile", { language: draft.language, country: draft.country, style: draft.style });
    if (!profile.ok) return fail(profile.error);

    const keep = new Set<number>();
    for (const key of draft.topics) {
      const result = await api<Interest>("POST", "me/interests", { kind: "topic", topic_key: key });
      if (!result.ok) return fail(result.error);
      keep.add(result.data.id);
    }
    for (const label of draft.custom) {
      const result = await api<Interest>("POST", "me/interests", { kind: "custom", label });
      if (!result.ok) return fail(result.error);
      keep.add(result.data.id);
    }
    // Interests from an earlier, unfinished onboarding that were deselected this time.
    for (const interest of me.interests) {
      if (!keep.has(interest.id)) await api("DELETE", `me/interests/${interest.id}`);
    }

    const done = await api("PUT", "me/profile", { onboarded: true });
    if (!done.ok) return fail(done.error);
    track("onboarded", { language: draft.language, interests: total });
    reloadTo("/feed");
  };

  const titles = [
    { title: t("onboarding.language.title"), hint: t("onboarding.language.hint") },
    { title: t("onboarding.country.title"), hint: t("onboarding.country.hint") },
    { title: t("onboarding.interests.title"), hint: t("onboarding.interests.hint") },
    { title: t("onboarding.style.title"), hint: t("onboarding.style.hint") },
  ];
  const current = titles[step]!;

  return (
    <div className="center-page">
      <header className="center-top">
        <Link href="/" className="brand" aria-label={BRAND}>
          <Brand />
        </Link>
        <span className="step-count mono">{t("onboarding.step", { n: step + 1, total: STEPS })}</span>
      </header>
      <main id="main" className="center-body onb" tabIndex={-1}>
        <ol className="steps" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => (
            <li key={i} data-done={i <= step ? "true" : undefined} />
          ))}
        </ol>
        <div className="onb-head">
          <h1 className="display display-sm" ref={headingRef} tabIndex={-1}>
            {current.title}
          </h1>
          <p className="lede">{current.hint}</p>
        </div>

        {step === 0 ? (
          <LanguagePicker
            legend={current.title}
            legendHidden
            languages={catalog.languages}
            value={draft.language}
            onChange={(language) => setDraft((d) => ({ ...d, language }))}
          />
        ) : step === 1 ? (
          <CountryPicker legend={current.title} legendHidden value={draft.country} onChange={(country) => setDraft((d) => ({ ...d, country }))} />
        ) : step === 2 ? (
          <InterestPicker
            legend={current.title}
            legendHidden
            topics={catalog.topics}
            selected={draft.topics}
            custom={draft.custom}
            max={MAX_INTERESTS}
            onToggle={(key) =>
              setDraft((d) => ({ ...d, topics: d.topics.includes(key) ? d.topics.filter((k) => k !== key) : [...d.topics, key] }))
            }
            onAddCustom={(label) => setDraft((d) => ({ ...d, custom: [...d.custom, label] }))}
            onRemoveCustom={(label) => setDraft((d) => ({ ...d, custom: d.custom.filter((c) => c !== label) }))}
          />
        ) : (
          <StylePicker
            legend={current.title}
            legendHidden
            styles={catalog.styles}
            value={draft.style}
            onChange={(style) => setDraft((d) => ({ ...d, style }))}
            now={now}
          />
        )}

        <div className="onb-footer">
          {step > 0 ? (
            <button type="button" className="btn btn-ghost" onClick={() => setStep((s) => s - 1)} disabled={busy}>
              <ArrowLeft size={14} weight="bold" aria-hidden="true" />
              {t("common.back")}
            </button>
          ) : null}
          {step === 2 ? (
            <span className="caption" role="status">
              {total >= MIN_INTERESTS ? t("onboarding.interests.count", { n: total }) : t("onboarding.interests.recommend")}
            </span>
          ) : error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : (
            <span className="caption" />
          )}
          {step < STEPS - 1 ? (
            <button type="button" className="btn btn-primary" onClick={() => setStep((s) => s + 1)} disabled={!canContinue}>
              {t("common.continue")}
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => void finish()} disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {busy ? t("onboarding.finishing") : t("onboarding.finish")}
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
