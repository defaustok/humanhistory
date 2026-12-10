import { en, type MessageKey } from "./en";
import { ru } from "./ru";
import { LOCALES, type Locale, type Message, type Vars } from "./types";

export type { Locale, MessageKey, Vars };
export { LOCALES };

const DICTIONARIES: Record<Locale, Partial<Record<MessageKey, Message>>> = { en, ru };

/** The UI locale for a content language: Russian gets Russian strings, every other language English (docs/API.md). */
export function uiLocaleOf(language: string | null | undefined): Locale {
  return language?.toLowerCase().startsWith("ru") ? "ru" : "en";
}

type LanguageRange = { tag: string; q: number };

/** `Accept-Language` ranges, best first. Malformed parts are skipped. */
export function parseAcceptLanguage(header: string | null | undefined): LanguageRange[] {
  if (!header) return [];
  const ranges: LanguageRange[] = [];
  header.split(",").forEach((part, index) => {
    const [rawTag, ...params] = part.trim().split(";");
    const tag = rawTag?.trim().toLowerCase();
    if (!tag || tag === "*" || !/^[a-z]{1,8}(-[a-z0-9]{1,8})*$/.test(tag)) return;
    let q = 1;
    for (const p of params) {
      const [k, v] = p.trim().split("=");
      if (k === "q") q = Number(v);
    }
    if (!Number.isFinite(q) || q <= 0) return;
    // Stable on equal q: earlier ranges win.
    ranges.push({ tag, q: q - index * 1e-6 });
  });
  return ranges.sort((a, b) => b.q - a.q);
}

/** The first supported base language in `Accept-Language`, or `fallback`. */
export function pickLanguage<T extends string>(
  header: string | null | undefined,
  supported: readonly T[],
  fallback: T,
): T {
  for (const { tag } of parseAcceptLanguage(header)) {
    const base = tag.split("-")[0] as T;
    if (supported.includes(base)) return base;
  }
  return fallback;
}

/** UI locale from `Accept-Language`, used before onboarding sets the profile language. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  return pickLanguage(header, LOCALES, "en");
}

/** A region guess from `Accept-Language` ("uk-UA" → "UA"), for the onboarding country default. */
export function regionFromAcceptLanguage(header: string | null | undefined): string {
  for (const { tag } of parseAcceptLanguage(header)) {
    const region = tag.split("-").find((p, i) => i > 0 && /^[a-z]{2}$/.test(p));
    if (region) return region.toUpperCase();
  }
  return "";
}

function format(locale: Locale, message: Message, vars?: Vars): string {
  let text: string;
  if (typeof message === "string") {
    text = message;
  } else {
    const n = Number(vars?.n ?? 0);
    const category = new Intl.PluralRules(locale).select(n) as keyof typeof message;
    text = message[category] ?? message.other;
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export type Translate = (key: MessageKey, vars?: Vars) => string;

/**
 * A translator for one locale. Missing keys fall back to English, then to the key itself,
 * so a half-translated dictionary never renders blank UI.
 */
export function translator(locale: string | null | undefined): Translate {
  const resolved: Locale = LOCALES.includes(locale as Locale) ? (locale as Locale) : "en";
  const dict = DICTIONARIES[resolved];
  return (key, vars) => {
    const message = dict[key] ?? en[key];
    if (message === undefined) return key;
    // A plural form missing in the locale's message falls back to the English message as a whole.
    return format(dict[key] ? resolved : "en", message, vars);
  };
}
