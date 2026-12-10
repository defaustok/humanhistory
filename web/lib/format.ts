import type { Locale } from "./i18n";

/** "99+" above 99, as the sidebar and chips show counts (docs/DESIGN.md). */
export function capCount(n: number): { value: number; plus: boolean } {
  return n > 99 ? { value: 99, plus: true } : { value: Math.max(0, n), plus: false };
}

/** Compact relative time for card meta: "now", "5m", "3h", "2d", then a short date. */
export function timeAgo(iso: string, now: number, locale: Locale): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  const ru = locale === "ru";
  if (seconds < 60) return ru ? "сейчас" : "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return ru ? `${minutes} мин` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return ru ? `${hours} ч` : `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return ru ? `${days} д` : `${days}d`;
  return new Intl.DateTimeFormat(ru ? "ru-RU" : "en-GB", { day: "numeric", month: "short" }).format(then);
}

/** Absolute date-time for the `title` and `dateTime` of a timestamp. */
export function fullDate(iso: string, locale: Locale): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(then);
}

/** The regional-indicator flag for an ISO 3166-1 alpha-2 code ("UA" → 🇺🇦). */
export function flagOf(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** A source's favicon through our own route (app/api/favicon): the reader's browser talks only to Glyphier. */
export function faviconUrl(domain: string): string {
  return `/api/favicon?d=${encodeURIComponent(domain)}`;
}

/** A same-origin path to return to after sign-in, or the fallback. Rejects absolute and protocol-relative URLs. */
export function safeReturnTo(value: string | string[] | null | undefined, fallback = "/feed"): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (raw.startsWith("/signin") || raw.startsWith("/api/")) return fallback;
  return raw;
}

/** Splits a card body into paragraphs. */
export function paragraphs(body: string): string[] {
  return body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}
