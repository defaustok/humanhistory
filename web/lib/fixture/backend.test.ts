import { describe, expect, it, vi } from "vitest";

import type { FeedCounts, FeedPage, Interest, Me, Profile } from "@/lib/api-types";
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
