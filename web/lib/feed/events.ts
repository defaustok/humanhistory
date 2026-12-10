import type { FeedEvent } from "@/lib/api-types";

/**
 * Reading signals for POST /v1/feed/events: queued in memory, flushed every 10 s in
 * batches of at most 100, and handed to `sendBeacon` when the page is hidden.
 */
export type EventSink = {
  send: (events: FeedEvent[]) => Promise<void>;
  /** Synchronous, best effort (navigator.sendBeacon); false when the browser refused it. */
  beacon: (events: FeedEvent[]) => boolean;
};

export const MAX_EVENTS_PER_CALL = 100;
const MAX_QUEUE = 1000;

export function createEventBatcher(sink: EventSink) {
  let queue: FeedEvent[] = [];
  let flushing: Promise<void> | null = null;

  async function drain() {
    while (queue.length) {
      const batch = queue.splice(0, MAX_EVENTS_PER_CALL);
      try {
        await sink.send(batch);
      } catch {
        // Keep them for the next tick (oldest dropped past the cap).
        queue = [...batch, ...queue].slice(-MAX_QUEUE);
        return;
      }
    }
  }

  return {
    push(event: FeedEvent) {
      queue.push(event);
      if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    },
    size: () => queue.length,
    /** Sends everything queued; concurrent calls share one drain. */
    flush(): Promise<void> {
      if (!queue.length) return flushing ?? Promise.resolve();
      flushing ??= drain().finally(() => {
        flushing = null;
      });
      return flushing;
    },
    /** For `pagehide` / `visibilitychange`: no awaiting, the page may be gone next tick. */
    flushBeacon() {
      while (queue.length) {
        const batch = queue.splice(0, MAX_EVENTS_PER_CALL);
        if (!sink.beacon(batch)) {
          queue = [...batch, ...queue];
          return;
        }
      }
    },
  };
}

export type EventBatcher = ReturnType<typeof createEventBatcher>;

type Timers = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};

/**
 * Impression rule: a card counts as seen once it has stayed at least 60% visible for 1 s.
 * Each item is reported once per page lifetime.
 */
export function createImpressionTracker(
  onImpression: (id: number) => void,
  { delayMs = 1000, threshold = 0.6, timers }: { delayMs?: number; threshold?: number; timers?: Timers } = {},
) {
  const t: Timers = timers ?? {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  const pending = new Map<number, unknown>();
  const reported = new Set<number>();
  return {
    visibility(id: number, ratio: number) {
      if (reported.has(id)) return;
      if (ratio >= threshold) {
        if (pending.has(id)) return;
        pending.set(
          id,
          t.setTimeout(() => {
            pending.delete(id);
            reported.add(id);
            onImpression(id);
          }, delayMs),
        );
      } else if (pending.has(id)) {
        t.clearTimeout(pending.get(id));
        pending.delete(id);
      }
    },
    markReported(id: number) {
      reported.add(id);
    },
    dispose() {
      for (const handle of pending.values()) t.clearTimeout(handle);
      pending.clear();
    },
  };
}

/** Time spent with a card expanded: `open` on expand, `dwell` on collapse or when the page goes away. */
export function createDwellTracker(now: () => number = Date.now) {
  const openedAt = new Map<number, number>();
  return {
    open(id: number) {
      if (!openedAt.has(id)) openedAt.set(id, now());
    },
    close(id: number): number | null {
      const start = openedAt.get(id);
      if (start === undefined) return null;
      openedAt.delete(id);
      return Math.max(0, now() - start);
    },
    /** Every open card's dwell so far; the clocks restart so a returning tab doesn't double count. */
    closeAll(): Array<{ id: number; ms: number }> {
      const t = now();
      const out = [...openedAt.entries()].map(([id, start]) => ({ id, ms: Math.max(0, t - start) }));
      for (const id of openedAt.keys()) openedAt.set(id, t);
      return out;
    },
    isOpen: (id: number) => openedAt.has(id),
  };
}
