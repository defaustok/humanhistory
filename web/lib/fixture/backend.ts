import type { Briefing, BriefingStory, DislikeReason, FeedItem, Interest, Profile, StyleKey } from "@/lib/api-types";
import type { Caller } from "@/lib/backend-proxy";
import { CATALOG, LANGUAGE_CODES, STYLE_KEYS, TOPICS, TOPIC_KEYS } from "@/lib/catalog";
import type { Locale } from "@/lib/i18n";

import { type BriefingCopy, type BriefingRef, BRIEFINGS } from "./briefings";
import { cardNext, type ExplainableStory, sampleExplainer } from "./explain";
import { customStoryCopy, type SampleStory, STORIES } from "./stories";

/**
 * An in-memory, stateful stand-in for the Go API (docs/API.md), used when INTERNAL_API_URL
 * is unset. Curation is simulated: a refresh becomes ready `refreshDelayMs` after it is
 * queued and is applied lazily on the user's next request, so there are no timers and the
 * clock can be injected in tests. Explainers and briefings answer 202 "preparing" on the first
 * request and are ready `refreshDelayMs` later.
 */

export type FixtureRequest = { method: string; path: string; search: string; body: unknown; caller: Caller };
export type FixtureResponse = { status: number; body?: unknown };
export type FixtureOptions = {
  now?: () => number;
  refreshDelayMs?: number;
  /** Go deletes the user row (and the session cascades); fixture mode does it through this hook. */
  onDeleteUser?: (userId: string) => Promise<void>;
  /** Override the sample pool (tests). */
  stories?: SampleStory[];
  /** Override the briefings by topic key (tests). */
  briefings?: Record<string, Record<Locale, BriefingCopy>>;
};

type StoredItem = FeedItem & {
  hidden: boolean;
  createdMs: number;
  opened: boolean;
  dwellMs: number;
  story: ExplainableStory;
  topics: string[];
  significance: number;
  /** When a requested explainer finishes "preparing". */
  explainerReadyAt: number | null;
};

type UserState = {
  profile: Profile | null;
  interests: Interest[];
  items: StoredItem[];
  usedStories: Set<string>;
  customRounds: Map<number, number>;
  pendingRefreshAt: number | null;
  lastRefreshQueuedAt: number | null;
  refreshedAt: string | null;
  refreshesToday: { day: string; count: number };
  memoEdited: boolean;
  feedbackSinceMemo: number;
  likedTopics: Map<string, number>;
  dislikeReasons: DislikeReason[];
  tunes: string[];
  /** Interest id → when its requested briefing finishes "preparing". */
  briefingReadyAt: Map<number, number>;
};

const MIN = 60_000;
const AUTO_REFRESH_AFTER_MS = 15 * MIN;
const REAUTH_WINDOW_MS = 15 * MIN;
const MAX_INTERESTS = 20;
const DAILY_REFRESH_LIMIT = 60;
const REASONS: ReadonlySet<string> = new Set(["topic", "source", "story", "country", "other"]);
const EVENT_KINDS: ReadonlySet<string> = new Set(["impression", "open", "dwell", "click"]);

const ok = (body?: unknown, status = 200): FixtureResponse => ({ status, body });
const noContent = (): FixtureResponse => ({ status: 204 });
const error = (code: string, status: number): FixtureResponse => ({ status, body: { error: code } });

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function encodeCursor(item: StoredItem): string {
  return Buffer.from(`${item.createdMs}:${item.id}`).toString("base64url");
}

function decodeCursor(cursor: string): { ms: number; id: number } | null {
  try {
    const [ms, id] = Buffer.from(cursor, "base64url").toString("utf8").split(":").map(Number);
    return Number.isFinite(ms) && Number.isFinite(id) ? { ms: ms!, id: id! } : null;
  } catch {
    return null;
  }
}

function newer(a: StoredItem, b: StoredItem): number {
  return b.createdMs - a.createdMs || b.id - a.id;
}

export class FixtureBackend {
  private users = new Map<string, UserState>();
  private nextItemId = 501;
  private nextInterestId = 1;
  private readonly now: () => number;
  private readonly refreshDelayMs: number;
  private readonly onDeleteUser?: (userId: string) => Promise<void>;
  private readonly stories: SampleStory[];
  private readonly briefings: Record<string, Record<Locale, BriefingCopy>>;

  constructor(options: FixtureOptions = {}) {
    this.now = options.now ?? Date.now;
    this.refreshDelayMs = options.refreshDelayMs ?? 4000;
    this.onDeleteUser = options.onDeleteUser;
    this.stories = options.stories ?? STORIES;
    this.briefings = options.briefings ?? BRIEFINGS;
  }

  async handle(req: FixtureRequest): Promise<FixtureResponse> {
    const parts = req.path.split("/").filter(Boolean).map(decodeURIComponent);
    if (parts[0] !== "v1") return error("not_found", 404);
    const [, a, b, c] = parts;
    const method = req.method.toUpperCase();
    const query = new URLSearchParams(req.search);

    if (a === "topics" && !b && method === "GET") return ok(CATALOG);

    const user = this.userFor(req.caller.userId);
    this.settle(user);

    if (a === "me") {
      if (!b) {
        if (method === "GET") return ok(this.me(req.caller, user));
        if (method === "DELETE") return this.deleteMe(req, user);
      }
      if (b === "profile" && method === "PUT") return this.putProfile(user, req.body);
      if (b === "interests") {
        if (!c && method === "GET") return ok({ interests: this.sortedInterests(user) });
        if (!c && method === "POST") return this.addInterest(user, req.body);
        if (c === "order" && method === "PUT") return this.orderInterests(user, req.body);
        if (c && c !== "order" && method === "DELETE") return this.deleteInterest(user, Number(c));
      }
      if (b === "memo" && !c) {
        if (method === "GET") return ok({ memo: user.profile?.memo ?? "", updated_at: user.profile?.memo_updated_at ?? null });
        if (method === "PUT") return this.putMemo(user, req.body);
        if (method === "DELETE") return this.resetMemo(user);
      }
      if (b === "tune" && method === "POST") return this.tune(user, req.body);
      return error("not_found", 404);
    }

    if (a === "interests" && c === "briefing" && method === "GET") return this.briefing(user, Number(b));

    if (a === "feed") {
      if (!b && method === "GET") return this.feed(user, query);
      if (b === "counts" && method === "GET") return this.counts(user, query);
      if (b === "refresh" && method === "POST") return this.refresh(user);
      if (b === "events" && method === "POST") return this.events(user, req.body);
      const id = Number(b);
      if (Number.isInteger(id) && c === "explainer" && method === "GET") {
        const item = user.items.find((i) => i.id === id && !i.hidden);
        return item ? this.explainer(user, item) : error("not_found", 404);
      }
      if (Number.isInteger(id) && method === "POST") {
        const item = user.items.find((i) => i.id === id);
        if (!item) return error("not_found", 404);
        if (c === "feedback") return this.feedback(user, item, req.body);
        if (c === "save") return this.save(item, req.body);
        if (c === "hide") {
          item.hidden = true;
          return noContent();
        }
      }
    }
    return error("not_found", 404);
  }

  // ───────────── state ─────────────

  private userFor(userId: string): UserState {
    let user = this.users.get(userId);
    if (!user) {
      user = {
        profile: null,
        interests: [],
        items: [],
        usedStories: new Set(),
        customRounds: new Map(),
        pendingRefreshAt: null,
        lastRefreshQueuedAt: null,
        refreshedAt: null,
        refreshesToday: { day: "", count: 0 },
        memoEdited: false,
        feedbackSinceMemo: 0,
        likedTopics: new Map(),
        dislikeReasons: [],
        tunes: [],
        briefingReadyAt: new Map(),
      };
      this.users.set(userId, user);
    }
    return user;
  }

  /** Applies a queued refresh whose simulated curation has finished. */
  private settle(user: UserState): void {
    if (user.pendingRefreshAt === null || this.now() < user.pendingRefreshAt) return;
    user.pendingRefreshAt = null;
    const first = user.items.length === 0;
    this.curate(user, first);
    user.refreshedAt = new Date(this.now()).toISOString();
  }

  private ru(user: UserState): boolean {
    return user.profile?.language === "ru";
  }

  /** Fixture copy exists in English and Russian; every other content language reads English. */
  private lang(user: UserState): Locale {
    return this.ru(user) ? "ru" : "en";
  }

  /** One id per story, shared by every user who gets it (custom stories are per interest). */
  private storyId(key: string): number {
    const index = this.stories.findIndex((s) => s.key === key);
    if (index >= 0) return 80 + index;
    const [, interest, round] = key.split("-").map(Number);
    return 2000 + (interest ?? 0) * 10 + (round ?? 0);
  }

  private sortedInterests(user: UserState): Interest[] {
    return [...user.interests].sort((x, y) => x.position - y.position);
  }

  private me(caller: Caller, user: UserState) {
    return {
      user: { id: caller.userId, email: caller.email, name: "" },
      profile: user.profile,
      interests: this.sortedInterests(user),
    };
  }

  // ───────────── profile & interests ─────────────

  private putProfile(user: UserState, body: unknown): FixtureResponse {
    if (!isRecord(body)) return error("bad_request", 400);
    const { language, country, style, onboarded } = body;
    if (language !== undefined && (typeof language !== "string" || !LANGUAGE_CODES.has(language))) return error("bad_request", 400);
    if (style !== undefined && (typeof style !== "string" || !STYLE_KEYS.has(style as StyleKey))) return error("bad_request", 400);
    if (country !== undefined && (typeof country !== "string" || (country !== "" && !/^[A-Z]{2}$/.test(country)))) {
      return error("bad_request", 400);
    }
    if (onboarded !== undefined && typeof onboarded !== "boolean") return error("bad_request", 400);
    const profile: Profile = user.profile ?? {
      language: "en",
      country: "",
      style: "brief",
      onboarded: false,
      memo: "",
      memo_updated_at: null,
    };
    const changed =
      (typeof language === "string" && language !== profile.language) ||
      (typeof country === "string" && country !== profile.country) ||
      (typeof style === "string" && style !== profile.style);
    if (typeof language === "string") profile.language = language;
    if (typeof country === "string") profile.country = country;
    if (typeof style === "string") profile.style = style as StyleKey;
    if (onboarded === true) profile.onboarded = true;
    user.profile = profile;
    if (changed) this.markStale(user);
    return ok(profile);
  }

  private addInterest(user: UserState, body: unknown): FixtureResponse {
    if (!isRecord(body)) return error("bad_request", 400);
    let interest: Omit<Interest, "id" | "position">;
    if (body.kind === "topic") {
      const key = body.topic_key;
      if (typeof key !== "string" || !TOPIC_KEYS.has(key)) return error("bad_request", 400);
      const existing = user.interests.find((i) => i.kind === "topic" && i.topic_key === key);
      if (existing) return ok(existing);
      const topic = TOPICS.find((t) => t.key === key)!;
      interest = { kind: "topic", topic_key: key, label: this.ru(user) ? topic.label.ru : topic.label.en };
    } else if (body.kind === "custom") {
      const label = typeof body.label === "string" ? body.label.trim().replace(/\s+/g, " ") : "";
      if (label.length < 1 || label.length > 60) return error("bad_request", 400);
      const existing = user.interests.find((i) => i.kind === "custom" && i.label.toLowerCase() === label.toLowerCase());
      if (existing) return ok(existing);
      interest = { kind: "custom", topic_key: null, label };
    } else {
      return error("bad_request", 400);
    }
    if (user.interests.length >= MAX_INTERESTS) return error("limit", 400);
    const position = user.interests.reduce((max, i) => Math.max(max, i.position + 1), 0);
    const created: Interest = { id: this.nextInterestId++, position, ...interest };
    user.interests.push(created);
    this.markStale(user);
    return ok(created, 201);
  }

  private deleteInterest(user: UserState, id: number): FixtureResponse {
    const index = user.interests.findIndex((i) => i.id === id);
    if (index < 0) return error("not_found", 404);
    user.interests.splice(index, 1);
    this.markStale(user);
    for (const item of user.items) {
      if (item.interest_id === id) {
        item.interest_id = null;
        item.interest_label = "";
      }
    }
    return noContent();
  }

  private orderInterests(user: UserState, body: unknown): FixtureResponse {
    if (!isRecord(body) || !Array.isArray(body.ids)) return error("bad_request", 400);
    const ids = body.ids;
    if (!ids.every((id) => Number.isInteger(id)) || new Set(ids).size !== ids.length) return error("bad_request", 400);
    const known = new Set(user.interests.map((i) => i.id));
    if (!ids.every((id) => known.has(id as number))) return error("bad_request", 400);
    const rest = this.sortedInterests(user).filter((i) => !ids.includes(i.id));
    [...ids.map((id) => user.interests.find((i) => i.id === id)!), ...rest].forEach((interest, position) => {
      interest.position = position;
    });
    return noContent();
  }

  // ───────────── memo, tune, account ─────────────

  private putMemo(user: UserState, body: unknown): FixtureResponse {
    if (!user.profile) return error("onboarding_required", 409);
    if (!isRecord(body) || typeof body.memo !== "string" || body.memo.length > 1500) return error("bad_request", 400);
    user.profile.memo = body.memo.trim();
    user.profile.memo_updated_at = new Date(this.now()).toISOString();
    user.memoEdited = true;
    return noContent();
  }

  private resetMemo(user: UserState): FixtureResponse {
    if (user.profile) {
      user.profile.memo = "";
      user.profile.memo_updated_at = null;
    }
    user.memoEdited = false;
    user.feedbackSinceMemo = 0;
    user.likedTopics.clear();
    user.dislikeReasons = [];
    user.tunes = [];
    return noContent();
  }

  private tune(user: UserState, body: unknown): FixtureResponse {
    if (!isRecord(body) || typeof body.text !== "string") return error("bad_request", 400);
    const text = body.text.trim();
    if (!text || text.length > 300) return error("bad_request", 400);
    user.tunes.push(text);
    this.distill(user);
    return noContent();
  }

  /** The simulated memo distillation: an English note from the profile and the feedback so far. */
  private distill(user: UserState): void {
    if (!user.profile) return;
    if (user.memoEdited) {
      const last = user.tunes.at(-1);
      if (last && !user.profile.memo.includes(last)) {
        user.profile.memo = `${user.profile.memo}\n\nAsked for: “${last}”.`.trim().slice(0, 1500);
        user.profile.memo_updated_at = new Date(this.now()).toISOString();
      }
      return;
    }
    const topics = user.interests.map((i) => (i.kind === "topic" ? TOPICS.find((t) => t.key === i.topic_key)?.label.en : i.label));
    const liked = [...user.likedTopics.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([key]) => TOPICS.find((t) => t.key === key)?.label.en.toLowerCase() ?? key);
    const lines = [
      `Follows ${topics.filter(Boolean).slice(0, 6).join(", ").toLowerCase() || "general news"}.`,
      user.profile.country ? `Based in ${user.profile.country}; weigh local angles.` : "",
      `Prefers the "${user.profile.style}" style.`,
      liked.length ? `Engages most with ${liked.join(", ")}.` : "",
      user.dislikeReasons.includes("source") ? "Distrusts some sources; prefer well-established outlets." : "",
      user.dislikeReasons.includes("story") ? "Tires of repeated coverage of the same story." : "",
      ...user.tunes.slice(-3).map((t) => `Asked for: “${t}”.`),
    ].filter(Boolean);
    user.profile.memo = lines.join(" ").slice(0, 1500);
    user.profile.memo_updated_at = new Date(this.now()).toISOString();
    user.feedbackSinceMemo = 0;
  }

  private async deleteMe(req: FixtureRequest, user: UserState): Promise<FixtureResponse> {
    const body = req.body;
    const confirm = isRecord(body) && typeof body.confirm_email === "string" ? body.confirm_email.trim().toLowerCase() : "";
    if (!confirm || confirm !== req.caller.email.toLowerCase()) return error("bad_request", 400);
    const age = this.now() - new Date(req.caller.sessionCreatedAt).getTime();
    if (!(age <= REAUTH_WINDOW_MS)) return error("reauth_required", 403);
    void user;
    this.users.delete(req.caller.userId);
    await this.onDeleteUser?.(req.caller.userId);
    return noContent();
  }

  // ───────────── feed ─────────────

  private remainingStories(user: UserState): SampleStory[] {
    return this.stories.filter((s) => !user.usedStories.has(s.key));
  }

  private hasCandidates(user: UserState): boolean {
    const customLeft = user.interests.some((i) => i.kind === "custom" && (user.customRounds.get(i.id) ?? 0) < 2);
    return customLeft || this.remainingStories(user).length > 0;
  }

  private queueRefresh(user: UserState): void {
    user.pendingRefreshAt = this.now() + this.refreshDelayMs;
    user.lastRefreshQueuedAt = this.now();
  }

  /** Like Go: a changed profile or interest list clears refreshed_at, so the next feed open curates at once. */
  private markStale(user: UserState): void {
    user.refreshedAt = null;
    user.lastRefreshQueuedAt = null;
  }

  /** Picks stories for the user: interest matches first, then significant general news. */
  private curate(user: UserState, first: boolean): void {
    const topicInterests = this.sortedInterests(user).filter((i) => i.kind === "topic");
    const keys = new Set(topicInterests.map((i) => i.topic_key!));
    const scored = this.remainingStories(user)
      .map((story) => {
        const match = story.topics.some((t) => keys.has(t));
        return { story, score: story.significance + (match ? 40 : -20), match };
      })
      .filter((s) => s.match || s.story.significance >= 50)
      .sort((x, y) => y.score - x.score);

    const available = scored.length;
    const target = first ? Math.max(Math.min(12, available - 6), Math.min(available, 6)) : Math.min(3, available);
    const picks = scored.slice(0, target);
    const lang = this.lang(user);
    const now = this.now();
    const created: StoredItem[] = [];

    picks.forEach(({ story }, index) => {
      user.usedStories.add(story.key);
      const interest = topicInterests.find((i) => story.topics.includes(i.topic_key!));
      // A first edition spreads over the last day; a refresh lands now.
      const createdMs = first ? now - index * 97 * MIN - 6 * MIN : now - index * 1000;
      created.push(this.item(story, interest ?? null, lang, createdMs));
    });

    for (const interest of user.interests.filter((i) => i.kind === "custom")) {
      const round = user.customRounds.get(interest.id) ?? 0;
      if (round >= 2 || (!first && created.length >= 4)) continue;
      user.customRounds.set(interest.id, round + 1);
      const custom = customStoryCopy(interest.label, round);
      const story: SampleStory = { key: `custom-${interest.id}-${round}`, topics: [], countries: [], significance: 30, ...custom };
      const createdMs = first ? now - (created.length * 97 + 30) * MIN : now - created.length * 1000;
      created.push(this.item(story, interest, lang, createdMs));
    }

    if (created.length) {
      // The two most significant become top stories.
      [...created]
        .sort((x, y) => y.significance - x.significance)
        .slice(0, first ? 2 : 1)
        .forEach((item) => (item.priority = "top"));
      // In a first edition, stories with a follow-up arrive as update cards that say what changed.
      if (first) {
        for (const item of created) {
          const update = item.story.update?.[lang];
          if (!update) continue;
          item.is_update = true;
          item.what_changed = update;
        }
      }
    }
    user.items.push(...created);
  }

  private item(story: SampleStory, interest: Interest | null, lang: Locale, createdMs: number): StoredItem {
    const copy = story[lang];
    return {
      id: this.nextItemId++,
      story_id: this.storyId(story.key),
      interest_id: interest?.id ?? null,
      interest_label: interest?.label ?? "",
      headline: copy.headline,
      bottom_line: copy.bottom_line,
      for_you: copy.for_you,
      next: cardNext(copy.next),
      what_changed: null,
      explainer: "pending",
      priority: "normal",
      is_update: false,
      created_at: new Date(createdMs).toISOString(),
      story_updated_at: new Date(createdMs - 4 * MIN).toISOString(),
      // Outlets covering the story: more than the few the card links to.
      source_count: Math.max(story.sources.length, Math.round(story.significance / 9)),
      sources: story.sources,
      reaction: null,
      saved: false,
      seen: false,
      hidden: false,
      createdMs,
      opened: false,
      dwellMs: 0,
      story,
      topics: story.topics,
      significance: story.significance,
      explainerReadyAt: null,
    };
  }

  /** "preparing" turns "ready" once its simulated writing time has passed. */
  private explainerStatus(item: StoredItem): FeedItem["explainer"] {
    if (item.explainer === "preparing" && item.explainerReadyAt !== null && this.now() >= item.explainerReadyAt) item.explainer = "ready";
    return item.explainer;
  }

  private publicItem(item: StoredItem): FeedItem {
    return {
      id: item.id,
      story_id: item.story_id,
      interest_id: item.interest_id,
      interest_label: item.interest_label,
      headline: item.headline,
      bottom_line: item.bottom_line,
      for_you: item.for_you,
      next: item.next,
      what_changed: item.what_changed,
      explainer: this.explainerStatus(item),
      priority: item.priority,
      is_update: item.is_update,
      created_at: item.created_at,
      story_updated_at: item.story_updated_at,
      source_count: item.source_count,
      sources: item.sources,
      reaction: item.reaction,
      saved: item.saved,
      seen: item.seen,
    };
  }

  // ───────────── explainers & briefings ─────────────

  /** GET /v1/feed/{id}/explainer: the first request starts the writing, later ones poll it. */
  private explainer(user: UserState, item: StoredItem): FixtureResponse {
    if (item.explainer === "pending") {
      item.explainer = "preparing";
      item.explainerReadyAt = this.now() + this.refreshDelayMs;
    }
    if (this.explainerStatus(item) !== "ready") return ok({ status: "preparing" }, 202);
    // Localized to the reader's current language, like Go.
    return ok(
      sampleExplainer(item.story, this.lang(user), {
        item_id: item.id,
        story_id: item.story_id,
        is_update: item.is_update,
        sources: item.sources,
        source_count: item.source_count,
        updated_at: new Date(item.explainerReadyAt ?? item.createdMs).toISOString(),
      }),
    );
  }

  /** GET /v1/interests/{id}/briefing: 204 for areas without enough news, else preparing → ready. */
  private briefing(user: UserState, id: number): FixtureResponse {
    const interest = user.interests.find((i) => i.id === id);
    if (!interest) return error("not_found", 404);
    const copy = interest.topic_key ? this.briefings[interest.topic_key]?.[this.lang(user)] : undefined;
    if (!copy) return noContent();
    let readyAt = user.briefingReadyAt.get(id);
    if (readyAt === undefined) {
      readyAt = this.now() + this.refreshDelayMs;
      user.briefingReadyAt.set(id, readyAt);
    }
    if (this.now() < readyAt) return ok({ status: "preparing" }, 202);
    const forces = copy.forces.map((force) => ({ ...force, stories: force.stories.map((ref) => this.briefingStory(user, ref)) }));
    const body: Briefing = {
      interest_id: interest.id,
      title: interest.label,
      summary: copy.summary,
      forces,
      changed: copy.changed,
      watch: copy.watch,
      story_count: new Set(forces.flatMap((f) => f.stories.map((s) => s.story_id))).size,
      // A shared briefing is written once for the topic, earlier than this reader asked for it.
      updated_at: new Date(readyAt - 40 * MIN).toISOString(),
    };
    return ok(body);
  }

  /** A cited story links to the reader's card for it when they have one. */
  private briefingStory(user: UserState, ref: BriefingRef): BriefingStory {
    if (!("key" in ref)) return { story_id: ref.story_id, item_id: null, headline: ref.headline };
    const item = user.items.find((i) => i.story.key === ref.key && !i.hidden);
    const story = this.stories.find((s) => s.key === ref.key);
    return {
      story_id: this.storyId(ref.key),
      item_id: item?.id ?? null,
      headline: item?.headline ?? story?.[this.lang(user)].headline ?? ref.key,
    };
  }

  private feed(user: UserState, query: URLSearchParams): FixtureResponse {
    if (!user.profile?.onboarded) return error("onboarding_required", 409);
    const interest = query.get("interest") ?? "all";
    const before = query.get("before");
    const limit = Math.min(Math.max(Number(query.get("limit")) || 20, 1), 50);

    if (interest === "all" && !before && user.pendingRefreshAt === null && this.hasCandidates(user)) {
      const last = user.lastRefreshQueuedAt;
      if (last === null || this.now() - last >= AUTO_REFRESH_AFTER_MS) this.queueRefresh(user);
    }

    let list = user.items.filter((i) => !i.hidden);
    if (interest === "saved") list = list.filter((i) => i.saved);
    else if (interest !== "all") {
      const id = Number(interest);
      if (!Number.isInteger(id)) return error("bad_request", 400);
      list = list.filter((i) => i.interest_id === id);
    }
    list.sort(newer);
    if (before) {
      const cursor = decodeCursor(before);
      if (!cursor) return error("bad_request", 400);
      list = list.filter((i) => i.createdMs < cursor.ms || (i.createdMs === cursor.ms && i.id < cursor.id));
    }
    const page = list.slice(0, limit);
    const last = page.at(-1);
    return ok({
      items: page.map((i) => this.publicItem(i)),
      next_cursor: list.length > limit && last ? encodeCursor(last) : null,
      refreshed_at: user.refreshedAt,
      refreshing: user.pendingRefreshAt !== null,
    });
  }

  private counts(user: UserState, query: URLSearchParams): FixtureResponse {
    const sinceRaw = query.get("since");
    const since = sinceRaw ? Date.parse(sinceRaw) : Number.NaN;
    const visible = user.items.filter((i) => !i.hidden);
    const unread: Record<string, number> = { all: 0 };
    for (const item of visible) {
      if (item.seen) continue;
      unread.all = (unread.all ?? 0) + 1;
      if (item.interest_id !== null) unread[String(item.interest_id)] = (unread[String(item.interest_id)] ?? 0) + 1;
    }
    const fresh = Number.isFinite(since) ? visible.filter((i) => i.createdMs > since).length : 0;
    return ok({ new: fresh, unread });
  }

  private refresh(user: UserState): FixtureResponse {
    if (!user.profile?.onboarded) return error("onboarding_required", 409);
    if (user.pendingRefreshAt !== null) return ok({ status: "running" });
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (user.refreshesToday.day !== day) user.refreshesToday = { day, count: 0 };
    if (user.refreshesToday.count >= DAILY_REFRESH_LIMIT) return error("limit", 429);
    if (!this.hasCandidates(user)) return ok({ status: "fresh" });
    user.refreshesToday.count += 1;
    this.queueRefresh(user);
    return ok({ status: "queued" }, 202);
  }

  private events(user: UserState, body: unknown): FixtureResponse {
    if (!isRecord(body) || !Array.isArray(body.events) || body.events.length > 100) return error("bad_request", 400);
    for (const event of body.events) {
      if (!isRecord(event) || typeof event.item_id !== "number" || typeof event.kind !== "string" || !EVENT_KINDS.has(event.kind)) {
        return error("bad_request", 400);
      }
    }
    for (const event of body.events as Array<Record<string, unknown>>) {
      const item = user.items.find((i) => i.id === event.item_id);
      if (!item) continue;
      if (event.kind === "impression") item.seen = true;
      if (event.kind === "open") item.opened = true;
      if (event.kind === "dwell" && typeof event.value_ms === "number") item.dwellMs += Math.max(0, Math.round(event.value_ms));
    }
    return noContent();
  }

  private feedback(user: UserState, item: StoredItem, body: unknown): FixtureResponse {
    if (!isRecord(body) || !("reaction" in body)) return error("bad_request", 400);
    const { reaction, reason } = body;
    if (reaction !== null && reaction !== "like" && reaction !== "dislike") return error("bad_request", 400);
    if (reaction === "dislike" && reason !== undefined && (typeof reason !== "string" || !REASONS.has(reason))) {
      return error("bad_request", 400);
    }
    item.reaction = reaction;
    if (reaction === "like") for (const t of item.topics) user.likedTopics.set(t, (user.likedTopics.get(t) ?? 0) + 1);
    // Go stores a dislike without a reason as "other".
    if (reaction === "dislike") user.dislikeReasons.push(typeof reason === "string" ? (reason as DislikeReason) : "other");
    if (reaction !== null) {
      user.feedbackSinceMemo += 1;
      if (user.feedbackSinceMemo >= 3) this.distill(user);
    }
    return noContent();
  }

  private save(item: StoredItem, body: unknown): FixtureResponse {
    if (!isRecord(body) || typeof body.saved !== "boolean") return error("bad_request", 400);
    item.saved = body.saved;
    return noContent();
  }
}

const globalForFixture = globalThis as unknown as { __glyphierFixture?: FixtureBackend };

/** One fixture backend per server process, shared by every route bundle. */
export function getFixtureBackend(options?: FixtureOptions): FixtureBackend {
  globalForFixture.__glyphierFixture ??= new FixtureBackend(options);
  return globalForFixture.__glyphierFixture;
}
