/**
 * glyphier.com is served through a Cloudflare Worker (infra/cloudflare/edge-proxy.js) that forwards
 * to the Railway web service. Railway then sees Cloudflare's address in `x-real-ip`, so the Worker
 * sends the visitor's address in `x-glyphier-client-ip`, together with a shared secret. That header is
 * trusted only when the secret matches EDGE_PROXY_SECRET, so a direct request can't choose its own
 * rate-limit bucket.
 */

export const CLIENT_IP_HEADER = "x-glyphier-client-ip";
export const PROXY_SECRET_HEADER = "x-glyphier-proxy-secret";

const IP = /^[0-9a-fA-F:.]{3,45}$/;

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The visitor's IP as vouched for by the edge proxy, or null when the request didn't come through it. */
export function proxiedClientIp(headers: Headers, secret: string | undefined): string | null {
  if (!secret || secret.length < 16) return null;
  const given = headers.get(PROXY_SECRET_HEADER);
  if (!given || !constantTimeEqual(given, secret)) return null;
  const ip = headers.get(CLIENT_IP_HEADER)?.trim() ?? "";
  return IP.test(ip) ? ip : null;
}

/**
 * Headers for better-auth: the proxy's client IP becomes `x-real-ip` (the first header better-auth
 * reads), and the proxy headers are always dropped so they never travel further.
 */
export function withClientIp(headers: Headers, secret: string | undefined): Headers {
  const out = new Headers(headers);
  const ip = proxiedClientIp(headers, secret);
  out.delete(CLIENT_IP_HEADER);
  out.delete(PROXY_SECRET_HEADER);
  if (ip) {
    out.set("x-real-ip", ip);
    out.set("x-forwarded-for", ip);
  }
  return out;
}
