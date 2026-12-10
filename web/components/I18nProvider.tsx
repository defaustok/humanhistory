"use client";

import { createContext, useContext, useMemo } from "react";

import { type Locale, translator, type Translate } from "@/lib/i18n";

type I18n = { locale: Locale; t: Translate };

const I18nContext = createContext<I18n>({ locale: "en", t: translator("en") });

/** Hands the server-chosen UI locale to client components. */
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, t: translator(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
