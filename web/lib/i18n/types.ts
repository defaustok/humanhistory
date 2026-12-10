/** Plural forms follow Intl.PluralRules categories; `other` is always required. */
export type Plural = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };
export type Message = string | Plural;

export type Locale = "en" | "ru";
export const LOCALES: readonly Locale[] = ["en", "ru"];

export type Vars = Record<string, string | number>;
