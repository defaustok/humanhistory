import { createHash, timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";

const TAG_RE = /^(day:\d{4}-\d{2}-\d{2}|index|latest)$/;

function sameSecret(given: string, expected: string): boolean {
  // Hash both first so the comparison has a fixed length and leaks nothing through timing.
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** The worker calls this after it publishes or regenerates a day (see docs/API.md). */
export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return Response.json({ error: "not_configured" }, { status: 503 });

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || !sameSecret(token, secret)) return Response.json({ error: "unauthorized" }, { status: 401 });

  let tags: unknown;
  try {
    tags = ((await req.json()) as { tags?: unknown }).tags;
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > 50 || !tags.every((t) => typeof t === "string" && TAG_RE.test(t))) {
    return Response.json({ error: "bad_tags" }, { status: 400 });
  }

  // expire: 0 → the next request fetches fresh data instead of serving stale content.
  for (const tag of tags as string[]) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: tags });
}
