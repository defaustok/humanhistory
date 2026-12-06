import { addDays, todayUTC } from "./dates";
import { FIXTURE_ESSAYS } from "./essays";
import type { Day, IndexEntry } from "./types";

/** Fixture mode is on whenever the Go API URL isn't configured (local dev, CI, Playwright). */
export const FIXTURE_DAYS = 90;

const TITLE_VARIANTS: string[][] = [
  ["The Arithmetic of Attention", "What Was Loud, and What Was Large", "A Day of Careful Counting", "The Rumour and the River"],
  ["A Quiet Day, Recorded Anyway", "Nothing of Weight, and Everything Else", "The Dog That Came Home", "An Ordinary Afternoon"],
  ["Negotiations at the Edge of Winter", "Drafts and Weather", "The Slow Glacier of Agreement", "Promises in a Warm November"],
  ["The Machines They Are Teaching", "Two Fears at Once", "On Being Discussed", "A Eulogy Rewritten"],
  ["What the Crowd Wanted", "A Planet of Gatherings", "The Queue and the Stone", "Refusing to Be Alone"],
];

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

function buildDay(date: string, dates: string[]): Day {
  const h = hash(date);
  const essayIdx = h % FIXTURE_ESSAYS.length;
  const base = FIXTURE_ESSAYS[essayIdx];
  const variants = TITLE_VARIANTS[essayIdx];
  const title = variants[(h >>> 8) % variants.length];
  const quiet = essayIdx === 1;
  const significance = quiet ? 6 + ((h >>> 4) % 20) : 30 + ((h >>> 4) % 63);
  const i = dates.indexOf(date);
  return {
    date,
    title,
    summary: base.summary,
    essay: base.essay,
    tags: base.tags.slice(0, 3 + ((h >>> 12) % 2)),
    significance,
    quiet_day: quiet,
    published_at: `${addDays(date, 1)}T03:31:00Z`,
    prev: i > 0 ? dates[i - 1] : null,
    next: i >= 0 && i < dates.length - 1 ? dates[i + 1] : null,
  };
}

export function fixtureIndex(now?: Date): IndexEntry[] {
  const dates = fixtureRange(now);
  return dates.map((date) => ({ date, title: buildDay(date, dates).title }));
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
