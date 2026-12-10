import { describe, expect, it, vi } from "vitest";

import type { Briefing, Explainer, FeedCounts, FeedPage, Interest, Me, Profile } from "@/lib/api-types";
import type { Caller } from "@/lib/backend-proxy";

import { FixtureBackend } from "./backend";

function setup(opts: { sessionAgeMin?: number } = {}) {
  let now = Date.parse("2026-12-10T12:00:00Z");
  const onDeleteUser = vi.fn(async () => {});
  const backend = new FixtureBackend({ now: () => now, refreshDelayMs: 2000, onDeleteUser });
  const caller: Caller = {
    userId: "u1",
    email: "reader@e2e.test",
    token: "t",
    sessionCreatedAt: new Date(now - (opts.sessionAgeMin ?? 1) * 60_000).toISOString(),
  };
  const call = <T,>(method: string, path: string, body?: unknown) => {
    const [p, q = ""] = path.split("?");
    return backend.handle({ method, path: p!, search: q ? `?${q}` : "", body, caller }) as Promise<{ status: number; body?: T }>;
  };
  return { call, advance: (ms: number) => (now += ms), onDeleteUser, now: () => now };
}

async function onboard(call: ReturnType<typeof setup>["call"]) {
  await call("PUT", "v1/me/profile", { language: "en", country: "UA", style: "context" });
  for (const key of ["ai", "space", "markets"]) await call("POST", "v1/me/interests", { kind: "topic", topic_key: key });
  await call("POST", "v1/me/interests", { kind: "custom", label: "Formula 1" });
  await call("PUT", "v1/me/profile", { onboarded: true });
}

describe("fixture backend", () => {
  it("serves the catalog and an empty profile before onboarding", async () => {
    const { call } = setup();
    const topics = await call<{ topics: unknown[]; styles: unknown[]; languages: unknown[] }>("GET", "v1/topics");
    expect(topics.body!.topics).toHaveLength(24);
    expect(topics.body!.styles).toHaveLength(4);
    const me = await call<Me>("GET", "v1/me");
    expect(me.body!.profile).toBeNull();
    expect((await call("GET", "v1/feed")).status).toBe(409);
  });

  it("validates the profile and interests", async () => {
    const { call } = setup();
    expect((await call("PUT", "v1/me/profile", { language: "xx" })).status).toBe(400);
    expect((await call("PUT", "v1/me/profile", { country: "ukraine" })).status).toBe(400);
    const p = await call<Profile>("PUT", "v1/me/profile", { language: "ru", style: "simple" });
    expect(p.body).toMatchObject({ language: "ru", style: "simple", onboarded: false });
    const first = await call<Interest>("POST", "v1/me/interests", { kind: "topic", topic_key: "ai" });
    expect(first.status).toBe(201);
    expect(first.body!.label).toBe("Искусственный интеллект");
    const dup = await call<Interest>("POST", "v1/me/interests", { kind: "topic", topic_key: "ai" });
    expect(dup.status).toBe(200);
    expect(dup.body!.id).toBe(first.body!.id);
    expect((await call("POST", "v1/me/interests", { kind: "custom", label: "" })).status).toBe(400);
    expect((await call("POST", "v1/me/interests", { kind: "custom", label: "x".repeat(61) })).status).toBe(400);
  });

  it("caps interests at 20, reorders and deletes", async () => {
    const { call } = setup();
    const ids: number[] = [];
    for (let i = 0; i < 20; i++) ids.push((await call<Interest>("POST", "v1/me/interests", { kind: "custom", label: `Topic ${i}` })).body!.id);
    expect(await call("POST", "v1/me/interests", { kind: "custom", label: "One more" })).toEqual({ status: 400, body: { error: "limit" } });
    expect((await call("PUT", "v1/me/interests/order", { ids: [ids[2], ids[0]] })).status).toBe(204);
    const list = (await call<{ interests: Interest[] }>("GET", "v1/me/interests")).body!.interests;
    expect(list.slice(0, 3).map((i) => i.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect((await call("DELETE", `v1/me/interests/${ids[0]}`)).status).toBe(204);
    expect((await call("DELETE", `v1/me/interests/${ids[0]}`)).status).toBe(404);
  });

  it("runs a first curation after a delay, then paginates with a cursor", async () => {
    const { call, advance } = setup();
    await onboard(call);
    const first = await call<FeedPage>("GET", "v1/feed?interest=all");
    expect(first.body).toMatchObject({ items: [], refreshing: true });
    advance(2500);
    const all = await call<FeedPage>("GET", "v1/feed?interest=all&limit=5");
    expect(all.body!.refreshing).toBe(false);
    expect(all.body!.items).toHaveLength(5);
    expect(all.body!.items.some((i) => i.priority === "top")).toBe(true);
    const created = all.body!.items.map((i) => i.created_at);
    expect([...created].sort().reverse()).toEqual(created);
    const next = await call<FeedPage>(`GET`, `v1/feed?interest=all&limit=5&before=${all.body!.next_cursor}`);
    expect(next.body!.items[0]!.created_at <= created.at(-1)!).toBe(true);
    expect(next.body!.items.map((i) => i.id)).not.toContain(all.body!.items[0]!.id);
  });

  it("refresh adds new stories that counts report since the last load", async () => {
    const { call, advance, now } = setup();
    await onboard(call);
    await call("GET", "v1/feed");
    advance(2500);
    const loaded = await call<FeedPage>("GET", "v1/feed?interest=all");
    const since = new Date(now()).toISOString();
    expect(loaded.body!.items.length).toBeGreaterThan(5);
    advance(1000);
    expect(await call("POST", "v1/feed/refresh")).toEqual({ status: 202, body: { status: "queued" } });
    expect(await call("POST", "v1/feed/refresh")).toEqual({ status: 200, body: { status: "running" } });
    const before = await call<FeedCounts>("GET", `v1/feed/counts?since=${since}`);
    expect(before.body!.new).toBe(0);
    advance(2500);
    const after = await call<FeedCounts>("GET", `v1/feed/counts?since=${since}`);
    expect(after.body!.new).toBeGreaterThan(0);
    expect(after.body!.unread.all).toBeGreaterThan(0);
  });

  it("records events, reactions, saves and hides", async () => {
    const { call, advance } = setup();
    await onboard(call);
    await call("GET", "v1/feed");
    advance(2500);
    const items = (await call<FeedPage>("GET", "v1/feed?interest=all")).body!.items;
    const [a, b, c] = items;
    const unreadBefore = (await call<FeedCounts>("GET", "v1/feed/counts")).body!.unread.all!;
    expect((await call("POST", "v1/feed/events", { events: [{ item_id: a!.id, kind: "impression" }, { item_id: a!.id, kind: "dwell", value_ms: 900 }] })).status).toBe(204);
    expect((await call<FeedCounts>("GET", "v1/feed/counts")).body!.unread.all).toBe(unreadBefore - 1);
    expect((await call("POST", "v1/feed/events", { events: [{ item_id: 1, kind: "teleport" }] })).status).toBe(400);
    expect((await call("POST", `v1/feed/${b!.id}/feedback`, { reaction: "dislike", reason: "source" })).status).toBe(204);
    expect((await call("POST", `v1/feed/${b!.id}/feedback`, { reaction: "dislike", reason: "vibes" })).status).toBe(400);
    expect((await call("POST", `v1/feed/${c!.id}/save`, { saved: true })).status).toBe(204);
    expect((await call("POST", `v1/feed/${a!.id}/hide`)).status).toBe(204);
    const after = (await call<FeedPage>("GET", "v1/feed?interest=all&limit=50")).body!.items;
    expect(after.find((i) => i.id === a!.id)).toBeUndefined();
    expect(after.find((i) => i.id === b!.id)?.reaction).toBe("dislike");
    const saved = (await call<FeedPage>("GET", "v1/feed?interest=saved")).body!.items;
    expect(saved.map((i) => i.id)).toEqual([c!.id]);
    const byInterest = (await call<FeedPage>(`GET`, `v1/feed?interest=${c!.interest_id ?? 0}`)).body!.items;
    expect(byInterest.every((i) => i.interest_id === c!.interest_id)).toBe(true);
  });

  it("keeps an edited memo, resets it, and folds tune requests in", async () => {
    const { call } = setup();
    await onboard(call);
    expect((await call("PUT", "v1/me/memo", { memo: "x".repeat(1501) })).status).toBe(400);
    expect((await call("PUT", "v1/me/memo", { memo: "Likes rockets." })).status).toBe(204);
    expect((await call("POST", "v1/me/tune", { text: "less crypto" })).status).toBe(204);
    const memo = (await call<{ memo: string; updated_at: string }>("GET", "v1/me/memo")).body!;
    expect(memo.memo).toContain("Likes rockets.");
    expect(memo.memo).toContain("less crypto");
    expect((await call("DELETE", "v1/me/memo")).status).toBe(204);
    expect((await call<{ memo: string }>("GET", "v1/me/memo")).body!.memo).toBe("");
  });

  it("writes cards in the contract's shape", async () => {
    const { call, advance } = setup();
    await onboard(call);
    await call("GET", "v1/feed");
    advance(2500);
    const items = (await call<FeedPage>("GET", "v1/feed?interest=all&limit=50")).body!.items;
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual([...FEED_ITEM_KEYS].sort());
      expect(item.bottom_line.length).toBeGreaterThan(0);
      expect(item.next.length).toBeLessThanOrEqual(2);
      for (const next of item.next) expect(Object.keys(next).sort()).toEqual(["horizon", "likelihood", "text"]);
      expect(item.explainer).toBe("pending");
      expect(item.source_count).toBeGreaterThanOrEqual(item.sources.length);
      expect(item.what_changed === null).toBe(!item.is_update);
    }
    // The same story keeps its id for everyone who gets it.
    const other = setup();
    await onboard(other.call);
    await other.call("GET", "v1/feed");
    other.advance(2500);
    const theirs = (await other.call<FeedPage>("GET", "v1/feed?interest=all&limit=50")).body!.items;
    const mine = new Map(items.map((i) => [i.headline, i.story_id]));
    for (const item of theirs) if (mine.has(item.headline)) expect(item.story_id).toBe(mine.get(item.headline));
  });

  it("deletes the account only with the right email and a fresh session", async () => {
    const stale = setup({ sessionAgeMin: 30 });
    await onboard(stale.call);
    expect(await stale.call("DELETE", "v1/me", { confirm_email: "reader@e2e.test" })).toEqual({ status: 403, body: { error: "reauth_required" } });

    const fresh = setup();
    await onboard(fresh.call);
    expect((await fresh.call("DELETE", "v1/me", { confirm_email: "someone@else.test" })).status).toBe(400);
    expect((await fresh.call("DELETE", "v1/me", { confirm_email: "READER@e2e.test" })).status).toBe(204);
    expect(fresh.onDeleteUser).toHaveBeenCalledWith("u1");
    expect((await fresh.call<Me>("GET", "v1/me")).body!.profile).toBeNull();
  });
});

const FEED_ITEM_KEYS = [
  "id",
  "story_id",
  "interest_id",
  "interest_label",
  "headline",
  "bottom_line",
  "for_you",
  "next",
  "what_changed",
  "explainer",
  "priority",
  "is_update",
  "created_at",
  "story_updated_at",
  "source_count",
  "sources",
  "reaction",
  "saved",
  "seen",
] as const;

const EXPLAINER_KEYS = [
  "item_id",
  "story_id",
  "version",
  "headline",
  "what_happened",
  "why_it_matters",
  "consequences",
  "context",
  "terms",
  "watch",
  "unclear",
  "what_changed",
  "sources",
  "source_count",
  "updated_at",
] as const;

/** An onboarded reader (AI, space, markets, Formula 1) with the first edition on hand. */
async function edition() {
  const ctx = setup();
  await onboard(ctx.call);
  await ctx.call("GET", "v1/feed");
  ctx.advance(2500);
  const items = (await ctx.call<FeedPage>("GET", "v1/feed?interest=all&limit=50")).body!.items;
  const interests = (await ctx.call<{ interests: Interest[] }>("GET", "v1/me/interests")).body!.interests;
  const byLabel = (label: string) => interests.find((i) => i.label === label)!;
  return { ...ctx, items, byLabel };
}

describe("fixture explainers", () => {
  it("answers 202 preparing first, then the explainer once it is written", async () => {
    const { call, advance, items } = await edition();
    const card = items.find((i) => i.headline.startsWith("EU finalises"))!;
    const path = `v1/feed/${card.id}/explainer`;

    expect(await call("GET", path)).toEqual({ status: 202, body: { status: "preparing" } });
    const listed = (await call<FeedPage>("GET", "v1/feed?interest=all&limit=50")).body!.items.find((i) => i.id === card.id)!;
    expect(listed.explainer).toBe("preparing");
    advance(1000);
    expect((await call("GET", path)).status).toBe(202);
    advance(1500);

    const ready = await call<Explainer>("GET", path);
    expect(ready.status).toBe(200);
    const explainer = ready.body!;
    expect(Object.keys(explainer).sort()).toEqual([...EXPLAINER_KEYS].sort());
    expect(explainer).toMatchObject({ item_id: card.id, story_id: card.story_id, headline: card.headline, what_changed: null, version: 1 });
    // A hand-written explainer has every section.
    for (const key of ["consequences", "context", "terms", "watch", "unclear"] as const) expect(explainer[key].length).toBeGreaterThan(0);
    expect(explainer.consequences.every((c) => c.who.length > 0)).toBe(true);
    expect(explainer.sources).toEqual(card.sources);
    const after = (await call<FeedPage>("GET", "v1/feed?interest=all&limit=50")).body!.items.find((i) => i.id === card.id)!;
    expect(after.explainer).toBe("ready");
  });

  it("derives an explainer from the card copy when there is no hand-written one", async () => {
    const { call, advance, items } = await edition();
    const card = items.find((i) => i.interest_label === "Formula 1")!;
    await call("GET", `v1/feed/${card.id}/explainer`);
    advance(2000);
    const explainer = (await call<Explainer>("GET", `v1/feed/${card.id}/explainer`)).body!;
    expect(explainer.what_happened.length).toBeGreaterThan(0);
    expect(explainer.why_it_matters.length).toBeGreaterThan(0);
    expect(explainer.context).toEqual([]);
    expect(explainer.terms).toEqual([]);
  });

  it("follows the reader's current language", async () => {
    const { call, advance, items } = await edition();
    const card = items.find((i) => i.headline.startsWith("EU finalises"))!;
    await call("PUT", "v1/me/profile", { language: "ru" });
    await call("GET", `v1/feed/${card.id}/explainer`);
    advance(2000);
    const explainer = (await call<Explainer>("GET", `v1/feed/${card.id}/explainer`)).body!;
    expect(explainer.headline).toMatch(/[а-я]/i);
    expect(explainer.what_happened).toMatch(/[а-я]/i);
  });

  it("an update card says what changed, and its explainer leads with it", async () => {
    const { call, advance, items } = await edition();
    const updates = items.filter((i) => i.is_update);
    expect(updates.length).toBeGreaterThan(0);
    const card = updates.find((i) => i.headline.includes("Black Sea"))!;
    expect(card.what_changed).toBeTruthy();
    await call("GET", `v1/feed/${card.id}/explainer`);
    advance(2000);
    const explainer = (await call<Explainer>("GET", `v1/feed/${card.id}/explainer`)).body!;
    expect(explainer.what_changed).toBeTruthy();
    expect(explainer.version).toBe(2);
  });

  it("answers 404 for someone else's or a hidden card", async () => {
    const { call, items } = await edition();
    expect((await call("GET", "v1/feed/99999/explainer")).status).toBe(404);
    await call("POST", `v1/feed/${items[0]!.id}/hide`);
    expect((await call("GET", `v1/feed/${items[0]!.id}/explainer`)).status).toBe(404);
  });
});

describe("fixture briefings", () => {
  it("prepares a topic briefing, then links its stories to the reader's cards", async () => {
    const { call, advance, items, byLabel } = await edition();
    const ai = byLabel("Artificial intelligence");
    const path = `v1/interests/${ai.id}/briefing`;
    expect(await call("GET", path)).toEqual({ status: 202, body: { status: "preparing" } });
    advance(1000);
    expect((await call("GET", path)).status).toBe(202);
    advance(1500);

    const res = await call<Briefing>("GET", path);
    expect(res.status).toBe(200);
    const briefing = res.body!;
    expect(briefing).toMatchObject({ interest_id: ai.id, title: "Artificial intelligence" });
    expect(briefing.forces.length).toBeGreaterThanOrEqual(3);
    expect(briefing.forces.length).toBeLessThanOrEqual(5);
    const stories = briefing.forces.flatMap((f) => f.stories);
    const ids = new Set(items.map((i) => i.id));
    const linked = stories.filter((s) => s.item_id !== null);
    expect(linked.length).toBeGreaterThan(0);
    for (const s of linked) expect(ids.has(s.item_id!)).toBe(true);
    expect(stories.some((s) => s.item_id === null)).toBe(true);
    expect(briefing.story_count).toBe(new Set(stories.map((s) => s.story_id)).size);
    expect(Date.parse(briefing.updated_at)).toBeLessThan(Date.now() + 1);
  });

  it("answers 204 for areas without enough news and 404 for someone else's interest", async () => {
    const { call, byLabel } = await edition();
    expect(await call("GET", `v1/interests/${byLabel("Markets").id}/briefing`)).toEqual({ status: 204 });
    expect(await call("GET", `v1/interests/${byLabel("Formula 1").id}/briefing`)).toEqual({ status: 204 });
    expect((await call("GET", "v1/interests/9999/briefing")).status).toBe(404);
  });

  it("drops the link when the reader hides the card", async () => {
    const { call, advance, byLabel } = await edition();
    const space = byLabel("Space");
    await call("GET", `v1/interests/${space.id}/briefing`);
    advance(2500);
    const first = (await call<Briefing>("GET", `v1/interests/${space.id}/briefing`)).body!;
    const linked = first.forces.flatMap((f) => f.stories).find((s) => s.item_id !== null)!;
    await call("POST", `v1/feed/${linked.item_id}/hide`);
    const again = (await call<Briefing>("GET", `v1/interests/${space.id}/briefing`)).body!;
    const same = again.forces.flatMap((f) => f.stories).filter((s) => s.story_id === linked.story_id);
    expect(same.every((s) => s.item_id === null)).toBe(true);
  });
});
