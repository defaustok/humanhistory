import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiResult } from "@/lib/api-client";

import { cachedDeep, clearDeepCache, type DeepState, pollDeep, POLL_TIMING, rememberDeep } from "./deep";

const ready = { ok: true, status: 200, data: { headline: "H" } } as const;
const preparing = { ok: true, status: 202, data: { status: "preparing" } } as const;
const deferred = { ok: true, status: 202, data: { status: "deferred" } } as const;
const empty = { ok: true, status: 204, data: undefined } as const;

/** A fetcher that answers from `script` in order, repeating the last answer. */
function scripted(...script: ApiResult<unknown>[]) {
  let call = 0;
  return vi.fn(async (signal: AbortSignal) => {
    void signal;
    return script[Math.min(call++, script.length - 1)]!;
  });
}

function run(fetcher: ReturnType<typeof scripted>) {
  const states: DeepState<unknown>[] = [];
  const stop = pollDeep(fetcher, (s) => states.push(s));
  return { states, stop, last: () => states.at(-1)?.status };
}

describe("pollDeep", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports content straight away when it is ready", async () => {
    const fetcher = scripted(ready);
    const { states } = run(fetcher);
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual([{ status: "ready", data: { headline: "H" } }]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("polls every 3 s while preparing, then shows the content", async () => {
    const fetcher = scripted(preparing, preparing, ready);
    const { states, last } = run(fetcher);
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toBe("preparing");
    await vi.advanceTimersByTimeAsync(2_999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(states.map((s) => s.status)).toEqual(["preparing", "preparing", "ready"]);
  });

  it("gives up after 2 minutes of preparing", async () => {
    const fetcher = scripted(preparing);
    const { last } = run(fetcher);
    await vi.advanceTimersByTimeAsync(POLL_TIMING.preparingLimitMs - 1);
    expect(last()).toBe("preparing");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(last()).toBe("error");
    const calls = fetcher.mock.calls.length;
    expect(calls).toBe(POLL_TIMING.preparingLimitMs / POLL_TIMING.preparingEveryMs + 1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetcher).toHaveBeenCalledTimes(calls);
  });

  it("polls once a minute while deferred, and restarts the 2-minute clock when preparing resumes", async () => {
    const fetcher = scripted(preparing, deferred, deferred, preparing, ready);
    const { states, last } = run(fetcher);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(last()).toBe("deferred");
    await vi.advanceTimersByTimeAsync(59_999);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000 + 3_000);
    expect(states.map((s) => s.status)).toEqual(["preparing", "deferred", "deferred", "preparing", "ready"]);
  });

  it("maps 204 to empty and errors to their code", async () => {
    const a = run(scripted(empty));
    const b = run(scripted({ ok: false, status: 404, error: "not_found" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.states).toEqual([{ status: "empty" }]);
    expect(b.states).toEqual([{ status: "error", code: "not_found" }]);
  });

  it("stops polling and aborts the request when stopped", async () => {
    let seen: AbortSignal | undefined;
    const fetcher = vi.fn(async (signal: AbortSignal) => {
      seen = signal;
      return preparing as ApiResult<unknown>;
    });
    const states: DeepState<unknown>[] = [];
    const stop = pollDeep(fetcher, (s) => states.push(s));
    await vi.advanceTimersByTimeAsync(0);
    stop();
    expect(seen?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(states).toHaveLength(1);
  });

  it("ignores an aborted request", async () => {
    const { states } = run(scripted({ ok: false, status: 0, error: "aborted" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual([]);
  });
});

describe("deep cache", () => {
  afterEach(() => clearDeepCache());

  it("keeps settled answers for maxAge and nothing else", () => {
    rememberDeep("interests/1/briefing", { status: "ready", data: 1 }, 1_000);
    rememberDeep("interests/2/briefing", { status: "empty" }, 1_000);
    rememberDeep("interests/3/briefing", { status: "preparing" }, 1_000);
    rememberDeep("interests/4/briefing", { status: "error", code: "internal" }, 1_000);
    expect(cachedDeep("interests/1/briefing", 300_000, 200_000)).toEqual({ status: "ready", data: 1 });
    expect(cachedDeep("interests/2/briefing", 300_000, 200_000)).toEqual({ status: "empty" });
    expect(cachedDeep("interests/3/briefing", 300_000, 200_000)).toBeNull();
    expect(cachedDeep("interests/4/briefing", 300_000, 200_000)).toBeNull();
    expect(cachedDeep("interests/1/briefing", 300_000, 301_000)).toBeNull();
  });
});
