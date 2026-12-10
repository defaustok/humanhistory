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

export type Horizon = "days" | "weeks" | "months" | "years";
export type Likelihood = "likely" | "possible" | "unlikely";

/** A likely consequence on a card: ≤ 20 words, labelled with its likelihood and horizon. */
export type NextStep = { text: string; horizon: Horizon; likelihood: Likelihood };

/** State of the full explanation: written, being written, or not started (opening it starts it). */
export type ExplainerStatus = "ready" | "preparing" | "pending";

export type FeedItem = {
  id: number;
  story_id: number;
  interest_id: number | null;
  interest_label: string;
  headline: string;
  /** 1–2 sentences: what happened and what it means. */
  bottom_line: string;
  /** One sentence on why it matters to this reader, or "". */
  for_you: string;
  /** 0–2 consequences. */
  next: NextStep[];
  /** Set only on update cards: what is new since the reader's earlier card. */
  what_changed: string | null;
  explainer: ExplainerStatus;
  priority: "top" | "normal";
  is_update: boolean;
  created_at: string;
  story_updated_at: string;
  /** Distinct outlets covering the story. */
  source_count: number;
  sources: Source[];
  reaction: Reaction;
  saved: boolean;
  seen: boolean;
};

/** A consequence in the full explanation, with who it affects. */
export type Consequence = NextStep & { who: string };

export type Term = { term: string; plain: string };

/** GET /v1/feed/{id}/explainer: the full explanation of a story, in the reader's language and style. */
export type Explainer = {
  item_id: number;
  story_id: number;
  version: number;
  headline: string;
  what_happened: string;
  why_it_matters: string;
  consequences: Consequence[];
  context: string[];
  terms: Term[];
  watch: string[];
  unclear: string[];
  /** Set when this explainer replaces an earlier version. */
  what_changed: string | null;
  sources: Source[];
  /** The story's distinct outlets, as on the card; `sources` lists only the reports it was written from. */
  source_count: number;
  updated_at: string;
};

export type Trend = "rising" | "steady" | "easing";

/** A story a briefing cites: `item_id` is the reader's card for it, or null when they have none. */
export type BriefingStory = { story_id: number; item_id: number | null; headline: string };

export type Force = { title: string; explanation: string; trend: Trend; stories: BriefingStory[] };

/** GET /v1/interests/{id}/briefing: "where things stand" in one of the reader's interests. */
export type Briefing = {
  interest_id: number;
  title: string;
  summary: string;
  forces: Force[];
  changed: string[];
  watch: string[];
  story_count: number;
  updated_at: string;
};

/** The 202 body of the explainer and briefing endpoints. */
export type Pending = { status: "preparing" | "deferred" };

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
