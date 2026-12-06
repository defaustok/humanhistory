/** Date helpers. Every date is a UTC calendar day written as "YYYY-MM-DD". */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86_400_000;

export function toUTC(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function fromUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const d = toUTC(value);
  return !Number.isNaN(d.getTime()) && fromUTC(d) === value;
}

export function addDays(date: string, n: number): string {
  return fromUTC(new Date(toUTC(date).getTime() + n * DAY_MS));
}

/** The same day n months later, clamped to the month's length (Jan 31 + 1 month → Feb 28/29). */
export function addMonths(date: string, n: number): string {
  const d = toUTC(date);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return fromUTC(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last))));
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / DAY_MS);
}

export function todayUTC(now: Date = new Date()): string {
  return fromUTC(now);
}

export function ordinalSuffix(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return "th";
  switch (n % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

export type DateParts = { day: number; suffix: string; month: string; year: number; weekday: string };

export function dateParts(date: string): DateParts {
  const d = toUTC(date);
  const day = d.getUTCDate();
  return {
    day,
    suffix: ordinalSuffix(day),
    month: MONTHS[d.getUTCMonth()],
    year: d.getUTCFullYear(),
    weekday: WEEKDAYS[d.getUTCDay()],
  };
}

/** "22nd of December, 2026" */
export function formatLong(date: string): string {
  const p = dateParts(date);
  return `${p.day}${p.suffix} of ${p.month}, ${p.year}`;
}

export function monthShort(date: string): string {
  return MONTHS[toUTC(date).getUTCMonth()].slice(0, 3);
}

/** Dial tick labels: the month name where the month changes, the year where the year changes. */
export function tickLabels(dates: string[]): (string | null)[] {
  return dates.map((d, i) => {
    if (i === 0) {
      // The chronicle's first day has no neighbour to compare with: mark it only when it opens a month or year.
      if (d.slice(5) === "01-01") return d.slice(0, 4);
      return d.slice(8) === "01" ? monthShort(d) : null;
    }
    const prev = dates[i - 1];
    if (d.slice(0, 4) !== prev.slice(0, 4)) return d.slice(0, 4);
    if (d.slice(5, 7) !== prev.slice(5, 7)) return monthShort(d);
    return null;
  });
}

/** Index of `date` in an ascending list, or the nearest index when it's missing (−1 for an empty list). */
export function nearestIndex(dates: string[], date: string): number {
  if (dates.length === 0) return -1;
  let lo = 0;
  let hi = dates.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] < date) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && dates[lo] !== date) {
    const before = Math.abs(daysBetween(dates[lo - 1], date));
    const after = Math.abs(daysBetween(date, dates[lo]));
    if (before <= after) return lo - 1;
  }
  return lo;
}

/** Parse the day from a pathname: "/2026-12-05" → "2026-12-05"; "/" → null; anything else → "invalid". */
export function dateFromPath(pathname: string | null | undefined): string | null | "invalid" {
  if (!pathname || pathname === "/") return null;
  const seg = pathname.replace(/^\/+|\/+$/g, "");
  return isValidDate(seg) ? seg : "invalid";
}
