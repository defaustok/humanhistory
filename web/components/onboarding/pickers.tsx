"use client";

import { Check, MagnifyingGlass, Plus, X } from "@phosphor-icons/react/dist/ssr";
import { useId, useMemo, useState } from "react";

import { StoryCard, type StoryCardHandlers } from "@/components/feed/StoryCard";
import { useI18n } from "@/components/I18nProvider";
import { InterestIcon } from "@/components/InterestIcon";
import type { Language, Style, StyleKey, Topic } from "@/lib/api-types";
import { flagOf } from "@/lib/format";
import { countryList, styleSample } from "@/lib/onboarding-data";

type Legend = { legend: string; legendHidden?: boolean };

function LegendEl({ legend, legendHidden }: Legend) {
  return <legend className={legendHidden ? "sr-only" : "label legend"}>{legend}</legend>;
}

export function LanguagePicker({ languages, value, onChange, ...legend }: Legend & { languages: Language[]; value: string; onChange: (code: string) => void }) {
  const name = useId();
  return (
    <fieldset className="fieldset">
      <LegendEl {...legend} />
      <div className="options">
        {languages.map((language) => (
          <label key={language.code} className="option option-row">
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={language.code}
              checked={value === language.code}
              onChange={() => onChange(language.code)}
            />
            <span lang={language.code}>{language.name}</span>
            <span className="mono">{language.code.toUpperCase()}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CountryPicker({ value, onChange, ...legend }: Legend & { value: string; onChange: (code: string) => void }) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const name = useId();
  const searchId = useId();
  const countries = useMemo(() => countryList(locale), [locale]);

  const q = query.trim().toLowerCase();
  const matches = q ? countries.filter((c) => c.search.includes(q)) : countries;
  // The current choice stays on top while browsing.
  const selected = !q && value ? countries.find((c) => c.code === value) : undefined;
  const list = selected ? [selected, ...matches.filter((c) => c.code !== value)] : matches;

  return (
    <fieldset className="fieldset">
      <LegendEl {...legend} />
      <div className="search-field">
        <MagnifyingGlass size={14} weight="bold" aria-hidden="true" />
        <label htmlFor={searchId} className="sr-only">
          {t("onboarding.country.search")}
        </label>
        <input
          id={searchId}
          className="input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("onboarding.country.search")}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className="country-list">
        {!q ? (
          <label className="option option-row">
            <input type="radio" className="sr-only" name={name} value="" checked={value === ""} onChange={() => onChange("")} />
            <span className="country-flag" aria-hidden="true">
              ·
            </span>
            <span>{t("onboarding.country.none")}</span>
          </label>
        ) : null}
        {list.map((country) => (
          <label key={country.code} className="option option-row">
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={country.code}
              checked={value === country.code}
              onChange={() => onChange(country.code)}
            />
            <span className="country-flag" aria-hidden="true">
              {flagOf(country.code)}
            </span>
            <span>{country.label}</span>
            <span className="mono">{country.code}</span>
          </label>
        ))}
        {list.length === 0 ? (
          <p className="empty-line" role="status">
            {t("onboarding.country.noResults", { q: query.trim() })}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}

type InterestPickerProps = Legend & {
  topics: Topic[];
  selected: string[];
  custom: string[];
  max: number;
  onToggle: (key: string) => void;
  onAddCustom: (label: string) => void;
  onRemoveCustom: (label: string) => void;
};

export function InterestPicker({ topics, selected, custom, max, onToggle, onAddCustom, onRemoveCustom, ...legend }: InterestPickerProps) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState("");
  const customId = useId();
  const total = selected.length + custom.length;
  const full = total >= max;
  const label = draft.trim().replace(/\s+/g, " ");
  const duplicate = custom.some((c) => c.toLowerCase() === label.toLowerCase());

  return (
    <div className="stack">
      <fieldset className="fieldset">
        <LegendEl {...legend} />
        <div className="chips">
          {topics.map((topic) => {
            const on = selected.includes(topic.key);
            return (
              <button
                key={topic.key}
                type="button"
                className="chip"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => onToggle(topic.key)}
              >
                <InterestIcon topicKey={topic.key} size={12} />
                {topic.label[locale]}
                <span className="chip-check" aria-hidden="true">
                  <Check size={12} weight="bold" />
                </span>
              </button>
            );
          })}
          {custom.map((c) => (
            <span key={c} className="chip" data-selected="true">
              <InterestIcon topicKey={null} label={c} size={12} />
              {c}
              <button type="button" className="chip-remove" aria-label={t("onboarding.interests.remove", { label: c })} onClick={() => onRemoveCustom(c)}>
                <X size={11} weight="bold" />
              </button>
            </span>
          ))}
        </div>
      </fieldset>
      <form
        className="field"
        onSubmit={(event) => {
          event.preventDefault();
          if (!label || duplicate || full) return;
          onAddCustom(label.slice(0, 60));
          setDraft("");
        }}
      >
        <label className="label" htmlFor={customId}>
          {t("onboarding.interests.custom")}
        </label>
        <div className="inline-form">
          <input
            id={customId}
            className="input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("onboarding.interests.customPlaceholder")}
            maxLength={60}
            autoComplete="off"
            disabled={full}
          />
          <button type="submit" className="btn btn-secondary" disabled={!label || duplicate || full}>
            <Plus size={14} weight="bold" aria-hidden="true" />
            {t("onboarding.interests.add")}
          </button>
        </div>
        {full ? <p className="hint">{t("addInterest.limit")}</p> : null}
      </form>
    </div>
  );
}

const NO_HANDLERS: StoryCardHandlers = {
  onReact: () => {},
  onSave: () => {},
  onHide: () => {},
  onExpand: () => {},
  onSourceClick: () => {},
};

export function StylePicker({ styles, value, onChange, now, ...legend }: Legend & { styles: Style[]; value: StyleKey; onChange: (style: StyleKey) => void; now: number }) {
  const { t, locale } = useI18n();
  const name = useId();
  const travel = locale === "ru" ? "Путешествия" : "Travel";
  return (
    <div className="stack">
      <fieldset className="fieldset">
        <LegendEl {...legend} />
        <div className="options options-2">
          {styles.map((style) => (
            <label key={style.key} className="option">
              <input type="radio" className="sr-only" name={name} value={style.key} checked={value === style.key} onChange={() => onChange(style.key)} />
              <span>{style.label[locale]}</span>
              <span className="option-sub">{style.description[locale]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="style-preview">
        <span className="style-preview-label">{t("onboarding.style.preview")}</span>
        <StoryCard key={value} item={styleSample(locale, value, travel, now)} topicKey="travel" now={now} handlers={NO_HANDLERS} preview headingLevel={3} />
      </div>
    </div>
  );
}
