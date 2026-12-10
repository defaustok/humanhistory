import { connection, type NextRequest } from "next/server";

import { isDevMailboxOpen, lastDevCode } from "@/lib/email/dev-mailbox";
import { isProductionRuntime } from "@/lib/runtime-env";

/**
 * The last sign-in code sent to an address, for Playwright. Exists only on a non-production
 * server started with E2E_DEV_MAILBOX=1; everywhere else it is a plain 404.
 */
export async function GET(request: NextRequest) {
  await connection();
  if (!isDevMailboxOpen(process.env, isProductionRuntime())) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const email = request.nextUrl.searchParams.get("email") ?? "";
  const entry = email ? lastDevCode(email) : null;
  if (!entry) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ code: entry.code, sent_at: new Date(entry.at).toISOString() }, { headers: { "cache-control": "no-store" } });
}
