import "server-only";

/**
 * A tiny in-memory, per-process sliding-window limiter for the BFF routes.
 * The cache absorbs normal traffic; this only stops a single client from
 * hammering the Go API through cache misses (for example by walking every date).
 */
const WINDOW_MS = 60_000;
const LIMIT = 240;
const hits = new Map<string, number[]>();

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}

export function allow(key: string, now = Date.now()): boolean {
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= LIMIT) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  }
  return true;
}
