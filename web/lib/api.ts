import "server-only";

import { PHASE_PRODUCTION_BUILD } from "next/constants";

import { isValidDate } from "./dates";
import { fixtureDay, fixtureIndex, fixtureLatest } from "./fixtures";
import type { Day, IndexEntry } from "./types";

/**
 * Server-side data access. Reads from the private Go API (docs/API.md) or,
 * when INTERNAL_API_URL is unset, from built-in fixtures.
 *
 * Responses go into Next's data cache under tags. The worker invalidates
 * those tags (`day:<date>`, `index`, `latest`) through /api/revalidate.
 */

const API = process.env.INTERNAL_API_URL?.replace(/\/+$/, "");
export const FIXTURE_MODE = !API;

const DAY_TTL = 3600; // a published day changes only when it's regenerated (and revalidated by tag)
const LIST_TTL = 300;

async function apiGet<T>(path: string, tags: string[], revalidate: number): Promise<T | null> {
  const res = await fetch(`${API}${path}`, {
    next: { tags, revalidate },
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`);
  return (await res.json()) as T;
}

export async function getIndex(): Promise<IndexEntry[]> {
  // Never touch the data source while `next build` prerenders static shells
  // (e.g. /_not-found). The dial then loads the index from /api/index instead.
  if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return [];
  if (FIXTURE_MODE) return fixtureIndex();
  try {
    const data = await apiGet<{ days: IndexEntry[] }>("/v1/index", ["index"], LIST_TTL);
    return data?.days ?? [];
  } catch (err) {
    // The dial falls back to fetching /api/index from the browser. This also
    // covers prerendering at build time, when the private API can't be reached.
    console.error("[api] index unavailable:", (err as Error).message);
    return [];
  }
}

export async function getDay(date: string): Promise<Day | null> {
  if (!isValidDate(date)) return null;
  if (FIXTURE_MODE) return fixtureDay(date);
  return apiGet<Day>(`/v1/days/${date}`, [`day:${date}`], DAY_TTL);
}

export async function getLatest(): Promise<Day | null> {
  if (FIXTURE_MODE) return fixtureLatest();
  return apiGet<Day>("/v1/days/latest", ["latest"], LIST_TTL);
}

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
