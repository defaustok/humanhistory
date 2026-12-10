import { describe, expect, it, vi } from "vitest";

import type { FeedEvent, FeedItem } from "@/lib/api-types";

import { createDwellTracker, createEventBatcher, createImpressionTracker } from "./events";
import { feedReducer, initialFeedState } from "./reducer";

function item(id: number, created: string, extra: Partial<FeedItem> = {}): FeedItem {
  return {
    id,
    story_id: id,
    interest_id: 12,
    interest_label: "AI",
    headline: `H${id}`,
    bottom_line: "b",
    for_you: "f",
    next: [],
    what_changed: null,
    explainer: "pending",
    priority: "normal",
    is_update: false,
    created_at: created,
    story_updated_at: created,
    source_count: 0,
    sources: [],
    reaction: null,
    saved: false,
    seen: false,
    ...extra,
  };
}

const page = (items: FeedItem[], next: string | null = null) => ({ items, next_cursor: next, refreshed_at: null, refreshing: false });

describe("feedReducer", () => {
  const loaded = feedReducer(initialFeedState("all", { all: 2, "12": 2 }), {
    type: "loaded",
    page: page([item(2, "2026-12-10T10:00:00Z"), item(1, "2026-12-10T09:00:00Z")], "c1"),
    now: "2026-12-10T11:00:00Z",
  });

  it("loads a page and polls from the newest story", () => {
    expect(loaded.status).toBe("ready");
    expect(loaded.since).toBe("2026-12-10T10:00:00Z");
    expect(loaded.cursor).toBe("c1");
  });

  it("polls from now when the first page is empty", () => {
    const empty = feedReducer(initialFeedState("all"), { type: "loaded", page: page([]), now: "2026-12-10T11:00:00Z" });
    expect(empty.since).toBe("2026-12-10T11:00:00Z");
  });

  it("prepends new stories once, clears the pill and moves `since`", () => {
    const withCount = feedReducer(loaded, { type: "counts", counts: { new: 2, unread: { all: 4 } } });
    expect(withCount.newCount).toBe(2);
    const next = feedReducer(withCount, {
      type: "prepend",
      items: [item(4, "2026-12-10T12:00:00Z"), item(3, "2026-12-10T11:30:00Z"), item(2, "2026-12-10T10:00:00Z")],
    });
    expect(next.items.map((i) => i.id)).toEqual([4, 3, 2, 1]);
    expect(next.justAdded).toEqual([4, 3]);
    expect(next.newCount).toBe(0);
    expect(next.since).toBe("2026-12-10T12:00:00Z");
  });

  it("appends the next page without duplicates", () => {
    const next = feedReducer(loaded, { type: "appended", page: page([item(1, "2026-12-10T09:00:00Z"), item(0, "2026-12-10T08:00:00Z")]) });
    expect(next.items.map((i) => i.id)).toEqual([2, 1, 0]);
    expect(next.cursor).toBeNull();
  });

  it("hides a story and restores it at the same place on undo", () => {
    const hidden = feedReducer(loaded, { type: "hide", id: 2 });
    expect(hidden.items.map((i) => i.id)).toEqual([1]);
    expect(hidden.undo?.index).toBe(0);
    const undone = feedReducer(hidden, { type: "undoHide" });
    expect(undone.items.map((i) => i.id)).toEqual([2, 1]);
    expect(undone.undo).toBeNull();
    const committed = feedReducer(hidden, { type: "commitHide" });
    expect(committed.items.map((i) => i.id)).toEqual([1]);
    expect(committed.undo).toBeNull();
  });

  it("records reactions and saves", () => {
    const liked = feedReducer(loaded, { type: "react", id: 1, reaction: "like" });
    expect(liked.items.find((i) => i.id === 1)?.reaction).toBe("like");
    const unliked = feedReducer(liked, { type: "react", id: 1, reaction: null });
    expect(unliked.items.find((i) => i.id === 1)?.reaction).toBeNull();
    const saved = feedReducer(loaded, { type: "save", id: 2, saved: true });
    expect(saved.items.find((i) => i.id === 2)?.saved).toBe(true);
  });

  it("marks a story seen once and lowers unread counts", () => {
    const seen = feedReducer(loaded, { type: "seen", id: 1 });
    expect(seen.unread).toEqual({ all: 1, "12": 1 });
    expect(feedReducer(seen, { type: "seen", id: 1 }).unread).toEqual({ all: 1, "12": 1 });
  });
});

describe("event batching", () => {
  it("flushes in batches of at most 100", async () => {
    const send = vi.fn(async (events: FeedEvent[]) => void events);
    const batcher = createEventBatcher({ send, beacon: () => true });
    for (let i = 0; i < 230; i++) batcher.push({ item_id: i, kind: "impression" });
    await batcher.flush();
    expect(send.mock.calls.map((c) => c[0].length)).toEqual([100, 100, 30]);
    expect(batcher.size()).toBe(0);
  });

  it("keeps events when a send fails and retries them later", async () => {
    let fail = true;
    const send = vi.fn(async () => {
      if (fail) throw new Error("offline");
    });
    const batcher = createEventBatcher({ send, beacon: () => true });
    batcher.push({ item_id: 1, kind: "open" });
    await batcher.flush();
    expect(batcher.size()).toBe(1);
    fail = false;
    await batcher.flush();
    expect(batcher.size()).toBe(0);
  });

  it("hands everything to sendBeacon on page hide", () => {
    const beacon = vi.fn(() => true);
    const batcher = createEventBatcher({ send: async () => {}, beacon });
    batcher.push({ item_id: 1, kind: "dwell", value_ms: 1200 });
    batcher.push({ item_id: 2, kind: "click", url: "https://example.com" });
    batcher.flushBeacon();
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(beacon.mock.calls[0]).toEqual([[{ item_id: 1, kind: "dwell", value_ms: 1200 }, { item_id: 2, kind: "click", url: "https://example.com" }]]);
    expect(batcher.size()).toBe(0);
  });

  it("logs an impression only after 1 s at 60% visibility, once", () => {
    vi.useFakeTimers();
    const seen = vi.fn();
    const tracker = createImpressionTracker(seen);
    tracker.visibility(7, 0.7);
    vi.advanceTimersByTime(900);
    tracker.visibility(7, 0.3); // scrolled away before 1 s
    vi.advanceTimersByTime(500);
    expect(seen).not.toHaveBeenCalled();
    tracker.visibility(7, 0.65);
    vi.advanceTimersByTime(1000);
    expect(seen).toHaveBeenCalledWith(7);
    tracker.visibility(7, 0.9);
    vi.advanceTimersByTime(2000);
    expect(seen).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("measures dwell from expand to collapse", () => {
    let t = 1000;
    const dwell = createDwellTracker(() => t);
    dwell.open(5);
    t += 4200;
    expect(dwell.close(5)).toBe(4200);
    expect(dwell.close(5)).toBeNull();
    dwell.open(6);
    t += 300;
    expect(dwell.closeAll()).toEqual([{ id: 6, ms: 300 }]);
    expect(dwell.isOpen(6)).toBe(true);
  });
});
