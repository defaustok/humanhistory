import { getTrustedOrigins } from "./trusted-origins";

const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

type OriginRequest = { method: string; headers: Headers; url: string };

function isSameOriginRequest(request: OriginRequest, trusted: readonly string[]): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // A missing Origin is trusted only when Fetch Metadata confirms the request came from this origin.
    return request.headers.get("sec-fetch-site") === "same-origin";
  }
  let own: string | null = null;
  try {
    own = new URL(request.url).origin;
  } catch {
    own = null;
  }
  return origin === own || trusted.includes(origin);
}

/**
 * CSRF guard for cookie-authenticated route handlers: true when a state-changing request did
 * not provably come from the app itself (a trusted `Origin`, or `Sec-Fetch-Site: same-origin`
 * when `Origin` is absent).
 */
export function isCrossSiteMutation(request: OriginRequest, trusted: readonly string[] = getTrustedOrigins()): boolean {
  return !SAFE_METHODS.has(request.method.toUpperCase()) && !isSameOriginRequest(request, trusted);
}
