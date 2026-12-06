import { addDays, todayUTC } from "./dates";
import { FIXTURE_ESSAYS } from "./essays";
import type { Day, IndexEntry } from "./types";

/** Fixture mode is on whenever the Go API URL isn't configured (local dev, CI, Playwright). */
export const FIXTURE_DAYS = 90;

export function hash(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function fixtureRange(now: Date = new Date()): string[] {
  const last = addDays(todayUTC(now), -1);
  const dates: string[] = [];
  for (let i = FIXTURE_DAYS - 1; i >= 0; i--) dates.push(addDays(last, -i));
  return dates;
}

/** An entry shows on the date it was written for; any other day gets one picked by a stable hash. */
function essayFor(date: string) {
  const own = FIXTURE_ESSAYS.find((e) => e.date === date);
  return own ?? FIXTURE_ESSAYS[hash(date) % FIXTURE_ESSAYS.length];
}

function buildDay(date: string, dates: string[]): Day {
  const base = essayFor(date);
  const i = dates.indexOf(date);
  return {
    date,
    title: base.title,
    summary: base.summary,
    essay: base.essay,
    tags: base.tags,
    significance: base.significance,
    quiet_day: base.quiet,
    published_at: `${addDays(date, 1)}T00:31:00Z`,
    prev: i > 0 ? dates[i - 1] : null,
    next: i >= 0 && i < dates.length - 1 ? dates[i + 1] : null,
  };
}

export function fixtureIndex(now?: Date): IndexEntry[] {
  const dates = fixtureRange(now);
  return dates.map((date) => ({ date, title: essayFor(date).title }));
}

export function fixtureDay(date: string, now?: Date): Day | null {
  const dates = fixtureRange(now);
  if (!dates.includes(date)) return null;
  return buildDay(date, dates);
}

export function fixtureLatest(now?: Date): Day | null {
  const dates = fixtureRange(now);
  return buildDay(dates[dates.length - 1], dates);
}
