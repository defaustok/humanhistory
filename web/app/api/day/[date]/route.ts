import type { NextRequest } from "next/server";

import { getDay } from "@/lib/api";
import { isValidDate } from "@/lib/dates";
import { allow, clientIp } from "@/lib/ratelimit";

/** BFF for the dial: one day as JSON, read through the tagged data cache. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/day/[date]">) {
  const { date } = await ctx.params;
  if (!isValidDate(date)) return Response.json({ error: "bad_date" }, { status: 400 });
  if (!allow(clientIp(req.headers))) return Response.json({ error: "rate_limited" }, { status: 429 });
  try {
    const day = await getDay(date);
    if (!day) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json(day, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=600" },
    });
  } catch (err) {
    console.error("[api/day]", date, (err as Error).message);
    return Response.json({ error: "upstream" }, { status: 502 });
  }
}
