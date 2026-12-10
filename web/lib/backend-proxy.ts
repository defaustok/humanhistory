import { isCrossSiteMutation } from "./request-origin";

/**
 * The browser → Next → Go hop (docs/API.md): CSRF check, session, header hygiene,
 * `X-Session-Token`, streamed response. Dependencies are injected so it can be tested
 * without better-auth or a network.
 */

/** Who the request is for: the better-auth session resolved on the server. */
export type Caller = {
  userId: string;
  email: string;
  /** The raw `session.token` row value (not the signed cookie). */
  token: string;
  sessionCreatedAt: string;
};

export type UpstreamRequest = {
  method: string;
  /** Path below the API root, without a leading slash: "v1/feed". */
  path: string;
  /** Query string including "?", or "". */
  search: string;
  headers: Headers;
  body?: ArrayBuffer;
  signal?: AbortSignal;
  caller: Caller;
};

export type ProxyDeps = {
  getCaller: (headers: Headers) => Promise<Caller | null>;
  forward: (request: UpstreamRequest) => Promise<Response>;
  trustedOrigins?: readonly string[];
};

export const SESSION_TOKEN_HEADER = "x-session-token";
export const MAX_BODY_BYTES = 256 * 1024;

const HOP_BY_HOP: ReadonlySet<string> = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Credentials and client-identity headers: the proxy sets its own, client values never reach Go. */
const BLOCKED_REQUEST: ReadonlySet<string> = new Set([
  "cookie",
  "authorization",
  SESSION_TOKEN_HEADER,
  "forwarded",
  "x-real-ip",
  "host",
  "content-length",
  "accept-encoding",
  "origin",
  "referer",
]);

const BLOCKED_RESPONSE: ReadonlySet<string> = new Set(["set-cookie", "content-encoding", "content-length"]);

const UNSAFE_SEGMENT = /[/\\\u0000-\u001F\u007F]/;
const ENCODED_TRAVERSAL = /%(2e|2f|5c|00)/i;

export function isSafePathSegment(segment: string): boolean {
  if (segment === "" || segment === "." || segment === "..") return false;
  return !UNSAFE_SEGMENT.test(segment) && !ENCODED_TRAVERSAL.test(segment);
}

function connectionListed(headers: Headers): Set<string> {
  return new Set(
    (headers.get("connection") ?? "")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function buildUpstreamHeaders(source: Headers, sessionToken: string): Headers {
  const out = new Headers();
  const listed = connectionListed(source);
  source.forEach((value, rawKey) => {
    const key = rawKey.toLowerCase();
    if (HOP_BY_HOP.has(key) || BLOCKED_REQUEST.has(key) || listed.has(key) || key.startsWith("x-forwarded-")) return;
    out.set(key, value);
  });
  out.set(SESSION_TOKEN_HEADER, sessionToken);
  // Compressing on the private hop would only be undone here and redone by Next.
  out.set("accept-encoding", "identity");
  return out;
}

export function buildDownstreamHeaders(source: Headers): Headers {
  const out = new Headers();
  const listed = connectionListed(source);
  source.forEach((value, rawKey) => {
    const key = rawKey.toLowerCase();
    if (HOP_BY_HOP.has(key) || BLOCKED_RESPONSE.has(key) || listed.has(key)) return;
    out.set(key, value);
  });
  out.set("cache-control", source.get("cache-control") ?? "no-store");
  return out;
}

function jsonError(code: string, status: number): Response {
  return Response.json({ error: code }, { status, headers: { "cache-control": "no-store" } });
}

async function readBody(request: Request): Promise<ArrayBuffer | undefined | "too_large"> {
  if (!request.body) return undefined;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    total += r.value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return "too_large";
    }
    chunks.push(r.value);
  }
  if (total === 0) return undefined;
  const body = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    body.set(c, offset);
    offset += c.byteLength;
  }
  return body.buffer;
}

export async function proxyBackendRequest(request: Request, segments: string[], deps: ProxyDeps): Promise<Response> {
  if (segments.length < 2 || segments[0] !== "v1" || !segments.every(isSafePathSegment)) {
    return jsonError("not_found", 404);
  }
  if (isCrossSiteMutation(request, deps.trustedOrigins)) return jsonError("forbidden", 403);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return jsonError("too_large", 413);

  const caller = await deps.getCaller(request.headers);
  if (!caller) return jsonError("unauthorized", 401);

  let body: ArrayBuffer | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const read = await readBody(request);
    if (read === "too_large") return jsonError("too_large", 413);
    body = read;
  }

  const url = new URL(request.url);
  try {
    const upstream = await deps.forward({
      method: request.method,
      path: segments.map(encodeURIComponent).join("/"),
      search: url.search,
      headers: buildUpstreamHeaders(request.headers, caller.token),
      body,
      signal: request.signal,
      caller,
    });
    // 204/304 must not carry a body.
    const nullBody = upstream.status === 204 || upstream.status === 304;
    return new Response(nullBody ? null : upstream.body, {
      status: upstream.status,
      headers: buildDownstreamHeaders(upstream.headers),
    });
  } catch (error) {
    if (request.signal?.aborted) return new Response(null, { status: 499 });
    const timeout = typeof error === "object" && error !== null && "name" in error && error.name === "TimeoutError";
    return jsonError(timeout ? "timeout" : "unavailable", timeout ? 504 : 502);
  }
}
