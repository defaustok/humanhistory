"use client";

import { useI18n } from "@/components/I18nProvider";
import type { Consequence, NextStep } from "@/lib/api-types";

type Props = {
  items: Array<NextStep | Consequence>;
  /** The list's accessible name; omit when a visible heading labels it. */
  label?: string;
  /** "card" is the compact card row; "full" is the explainer's, with who is affected. */
  size?: "card" | "full";
};

/**
 * Consequence rows (docs/DESIGN.md): a likelihood dot, a mono "Likely · weeks" label, then the
 * text in ink. The dot carries the colour; the label carries the meaning, so colour is never alone.
 */
export function NextRows({ items, label, size = "card" }: Props) {
  const { t } = useI18n();
  if (!items.length) return null;
  return (
    <ul className="next" data-size={size} aria-label={label}>
      {items.map((step, index) => (
        <li key={index} className="next-row">
          <span className="next-meta mono">
            <span className={`dot dot-${step.likelihood}`} aria-hidden="true" />
            {t(`likelihood.${step.likelihood}`)} · {t(`horizon.${step.horizon}`)}
          </span>
          <span className="next-text">
            {step.text}
            {"who" in step && step.who ? (
              <span className="next-who">
                {t("explainer.who")}: {step.who}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
