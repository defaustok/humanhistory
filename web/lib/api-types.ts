/** Shapes of the Go API (docs/API.md). Request and response bodies are fixed by that contract. */

export type Localized = { en: string; ru: string };

export type Topic = { key: string; label: Localized };
export type Style = { key: StyleKey; label: Localized; description: Localized };
export type Language = { code: string; name: string };

export type Catalog = { topics: Topic[]; styles: Style[]; languages: Language[] };

export type StyleKey = "brief" | "context" | "simple" | "story";

export type Profile = {
  language: string;
  country: string;
  style: StyleKey;
  onboarded: boolean;
  memo: string;
  memo_updated_at: string | null;
};

export type Interest = {
  id: number;
  kind: "topic" | "custom";
  topic_key: string | null;
  label: string;
  position: number;
};

export type Me = {
  user: { id: string; email: string; name: string };
  profile: Profile | null;
  interests: Interest[];
};

export type Source = { name: string; url: string; domain: string; lang: string };

export type Reaction = "like" | "dislike" | null;
export type DislikeReason = "topic" | "source" | "story" | "country" | "other";

export type FeedItem = {
  id: number;
  story_id: number;
  interest_id: number | null;
  interest_label: string;
  headline: string;
  body: string;
  focus: string;
  priority: "top" | "normal";
  is_update: boolean;
  created_at: string;
  story_updated_at: string;
  sources: Source[];
  reaction: Reaction;
  saved: boolean;
  seen: boolean;
};

export type FeedPage = {
  items: FeedItem[];
  next_cursor: string | null;
  refreshed_at: string | null;
  refreshing: boolean;
};

export type FeedCounts = { new: number; unread: Record<string, number> };

export type RefreshStatus = "queued" | "fresh" | "running";

export type EventKind = "impression" | "open" | "dwell" | "click";
export type FeedEvent =
  | { item_id: number; kind: "impression" | "open" }
  | { item_id: number; kind: "dwell"; value_ms: number }
  | { item_id: number; kind: "click"; url: string };

/** `interest` query value: an interest id, all, or saved. */
export type FeedFilter = number | "all" | "saved";

export type ApiErrorCode =
  | "unauthorized"
  | "not_found"
  | "bad_request"
  | "onboarding_required"
  | "limit"
  | "internal"
  | "reauth_required";
