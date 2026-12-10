import type { ApiErrorCode } from "@/lib/api-types";
import type { ApiResult } from "@/lib/api-client";

/**
 * The client side of the two "deep" endpoints (GET /v1/feed/{id}/explainer and
 * GET /v1/interests/{id}/briefing, docs/API.md): 200 is the content, 202 means it is being
 * written (poll every 3 s) or deferred by the daily budget (poll every minute), 204 means
 * there is nothing to show. Framework-free so the timing can be tested with fake timers.
 */

export type DeepState<T> =
  | { status: "loading" }
  | { status: "preparing" }
  | { status: "deferred" }
  | { status: "ready"; data: T }
  /** 204: not enough material (briefings only). */
  | { status: "empty" }
  /** `timeout`: still preparing after `preparingLimitMs`. */
  | { status: "error"; code: ApiErrorCode | "network" | "timeout" };

export const LOADING: DeepState<never> = { status: "loading" };

export type PollTiming = { preparingEveryMs: number; preparingLimitMs: number; deferredEveryMs: number };

export const POLL_TIMING: PollTiming = { preparingEveryMs: 3_000, preparingLimitMs: 120_000, deferredEveryMs: 60_000 };

type Fetcher = (signal: AbortSignal) => Promise<ApiResult<unknown>>;

function isDeferred(body: unknown): boolean {
  return typeof body === "object" && body !== null && "status" in body && body.status === "deferred";
}

/**
 * Fetches until the content is ready, empty or failed, reporting each state. Returns a stop
 * function that cancels the pending timer and request. The first state arrives asynchronously,
 * so callers start from `LOADING`.
 */
export function pollDeep<T>(fetcher: Fetcher, onState: (state: DeepState<T>) => void, timing: PollTiming = POLL_TIMING): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let preparingSince: number | null = null;

  const again = (ms: number) => {
    timer = setTimeout(() => void run(), ms);
  };

  const run = async () => {
    controller = new AbortController();
    const result = await fetcher(controller.signal);
    if (stopped) return;
    if (!result.ok) {
      if (result.error !== "aborted") onState({ status: "error", code: result.error });
      return;
    }
    if (result.status === 204) return onState({ status: "empty" });
    if (result.status !== 202) return onState({ status: "ready", data: result.data as T });
    if (isDeferred(result.data)) {
      preparingSince = null;
      onState({ status: "deferred" });
      return again(timing.deferredEveryMs);
    }
    preparingSince ??= Date.now();
    if (Date.now() - preparingSince >= timing.preparingLimitMs) return onState({ status: "error", code: "timeout" });
    onState({ status: "preparing" });
    again(timing.preparingEveryMs);
  };

  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
  };
}

/** Settled answers (content or 204) per API path, kept for the session so revisits don't refetch. */
const settled = new Map<string, { state: DeepState<unknown>; at: number }>();

export function cachedDeep<T>(path: string, maxAgeMs: number, now = Date.now()): DeepState<T> | null {
  const hit = settled.get(path);
  return hit && now - hit.at < maxAgeMs ? (hit.state as DeepState<T>) : null;
}

export function rememberDeep(path: string, state: DeepState<unknown>, now = Date.now()): void {
  if (state.status === "ready" || state.status === "empty") settled.set(path, { state, at: now });
}

/** Tests only. */
export function clearDeepCache(): void {
  settled.clear();
}
