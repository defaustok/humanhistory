import "server-only";

import type { Caller, UpstreamRequest } from "./backend-proxy";
import { getPool } from "./db";
import { getFixtureBackend } from "./fixture/backend";

/** Time allowed for Go to start answering. */
const UPSTREAM_TIMEOUT_MS = 20_000;

function apiBase(): string | null {
  const url = process.env.INTERNAL_API_URL?.trim();
  return url ? url.replace(/\/+$/, "") : null;
}

/** Fixture mode: no INTERNAL_API_URL, so an in-memory backend answers every /v1 call. */
export function isFixtureMode(): boolean {
  return apiBase() === null;
}

function fixture() {
  return getFixtureBackend({
    refreshDelayMs: Number(process.env.FIXTURE_REFRESH_DELAY_MS) || 4000,
    // Go deletes the user row on DELETE /v1/me and every session cascades; do the same here.
    onDeleteUser: async (userId) => {
      await getPool().query("DELETE FROM users WHERE id = $1", [userId]);
    },
  });
}

function parseJSON(body: ArrayBuffer | undefined): unknown {
  if (!body || body.byteLength === 0) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return Symbol.for("invalid-json");
  }
}

async function forwardToFixture(req: UpstreamRequest): Promise<Response> {
  const body = parseJSON(req.body);
  if (body === Symbol.for("invalid-json")) return Response.json({ error: "bad_request" }, { status: 400 });
  const res = await fixture().handle({ method: req.method, path: req.path, search: req.search, body, caller: req.caller });
  if (res.status === 204 || res.body === undefined) return new Response(null, { status: res.status });
  return Response.json(res.body, { status: res.status });
}

/** Sends one request to Go (with `X-Session-Token` already in `headers`) or to the fixture backend. */
export async function forwardToBackend(req: UpstreamRequest): Promise<Response> {
  const base = apiBase();
  if (!base) return forwardToFixture(req);
  const timeout = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  return fetch(`${base}/${req.path}${req.search}`, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    cache: "no-store",
    redirect: "manual",
    signal: req.signal ? AbortSignal.any([req.signal, timeout]) : timeout,
  });
}

/** For server components: one JSON call to the backend as the given user. */
export async function backendJSON<T>(
  caller: Caller,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; data: T | null }> {
  const headers = new Headers({ accept: "application/json", "x-session-token": caller.token });
  let encoded: ArrayBuffer | undefined;
  if (body !== undefined) {
    headers.set("content-type", "application/json");
    encoded = new TextEncoder().encode(JSON.stringify(body)).buffer as ArrayBuffer;
  }
  const [pathname, search = ""] = path.split("?");
  const res = await forwardToBackend({
    method,
    path: pathname!.replace(/^\/+/, ""),
    search: search ? `?${search}` : "",
    headers,
    body: encoded,
    caller,
  });
  if (res.status === 204) return { status: 204, data: null };
  const data = (await res.json().catch(() => null)) as T | null;
  return { status: res.status, data };
}
