import type { FeedCounts, FeedFilter, FeedItem, FeedPage, Reaction } from "@/lib/api-types";

/** Client state of one feed view (components/feed/FeedView.tsx). */
export type FeedState = {
  filter: FeedFilter;
  items: FeedItem[];
  cursor: string | null;
  status: "loading" | "ready" | "error";
  loadingMore: boolean;
  /** A curation job is queued or running for this user. */
  refreshing: boolean;
  /** Newest `created_at` on screen: the `since` for counts polling. */
  since: string | null;
  /** Stories created after `since` that aren't shown yet (the "N new stories" pill). */
  newCount: number;
  unread: Record<string, number>;
  /** Ids prepended by the last "show new" (entrance animation). */
  justAdded: number[];
  /** The last hidden story, until its undo window closes. */
  undo: { item: FeedItem; index: number } | null;
};

export type FeedAction =
  | { type: "reset"; filter: FeedFilter }
  | { type: "loaded"; page: FeedPage; now: string }
  | { type: "loadFailed" }
  | { type: "loadingMore" }
  | { type: "appended"; page: FeedPage }
  | { type: "appendFailed" }
  | { type: "counts"; counts: FeedCounts }
  | { type: "prepend"; items: FeedItem[] }
  | { type: "refreshing"; value: boolean }
  | { type: "react"; id: number; reaction: Reaction }
  | { type: "save"; id: number; saved: boolean }
  | { type: "hide"; id: number }
  | { type: "undoHide" }
  | { type: "commitHide" }
  | { type: "seen"; id: number };

export function initialFeedState(filter: FeedFilter, unread: Record<string, number> = {}): FeedState {
  return {
    filter,
    items: [],
    cursor: null,
    status: "loading",
    loadingMore: false,
    refreshing: false,
    since: null,
    newCount: 0,
    unread,
    justAdded: [],
    undo: null,
  };
}

function newest(items: FeedItem[], fallback: string | null): string | null {
  let best = fallback;
  for (const item of items) if (!best || item.created_at > best) best = item.created_at;
  return best;
}

function patch(items: FeedItem[], id: number, change: Partial<FeedItem>): FeedItem[] {
  return items.map((item) => (item.id === id ? { ...item, ...change } : item));
}

function decrement(unread: Record<string, number>, key: string): Record<string, number> {
  const value = unread[key];
  return value ? { ...unread, [key]: Math.max(0, value - 1) } : unread;
}

export function feedReducer(state: FeedState, action: FeedAction): FeedState {
  switch (action.type) {
    case "reset":
      return { ...initialFeedState(action.filter, state.unread), refreshing: state.refreshing };
    case "loaded":
      return {
        ...state,
        items: action.page.items,
        cursor: action.page.next_cursor,
        status: "ready",
        refreshing: action.page.refreshing,
        // An empty first page polls from now; otherwise from the newest story on screen.
        since: newest(action.page.items, null) ?? action.now,
        newCount: 0,
        justAdded: [],
      };
    case "loadFailed":
      return { ...state, status: state.items.length ? "ready" : "error" };
    case "loadingMore":
      return { ...state, loadingMore: true };
    case "appended": {
      const known = new Set(state.items.map((i) => i.id));
      return {
        ...state,
        items: [...state.items, ...action.page.items.filter((i) => !known.has(i.id))],
        cursor: action.page.next_cursor,
        loadingMore: false,
      };
    }
    case "appendFailed":
      return { ...state, loadingMore: false };
    case "counts":
      return { ...state, newCount: action.counts.new, unread: action.counts.unread };
    case "prepend": {
      const known = new Set(state.items.map((i) => i.id));
      const fresh = action.items.filter((i) => !known.has(i.id));
      return {
        ...state,
        items: [...fresh, ...state.items],
        since: newest(action.items, state.since),
        newCount: 0,
        justAdded: fresh.map((i) => i.id),
        status: "ready",
      };
    }
    case "refreshing":
      return { ...state, refreshing: action.value };
    case "react":
      return { ...state, items: patch(state.items, action.id, { reaction: action.reaction }) };
    case "save":
      return { ...state, items: patch(state.items, action.id, { saved: action.saved }) };
    case "hide": {
      const index = state.items.findIndex((i) => i.id === action.id);
      if (index < 0) return state;
      const item = state.items[index]!;
      return { ...state, items: state.items.filter((i) => i.id !== action.id), undo: { item, index } };
    }
    case "undoHide": {
      if (!state.undo) return state;
      const items = [...state.items];
      items.splice(Math.min(state.undo.index, items.length), 0, state.undo.item);
      return { ...state, items, undo: null };
    }
    case "commitHide":
      return { ...state, undo: null };
    case "seen": {
      const item = state.items.find((i) => i.id === action.id);
      if (!item || item.seen) return state;
      let unread = decrement(state.unread, "all");
      if (item.interest_id !== null) unread = decrement(unread, String(item.interest_id));
      return { ...state, items: patch(state.items, action.id, { seen: true }), unread };
    }
  }
}
