import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/lib/auth";
import { withClientIp } from "@/lib/edge-proxy";

function handler() {
  return toNextJsHandler(getAuth());
}

/** Rebuilds the request with the visitor's IP from the edge proxy (lib/edge-proxy.ts) for rate limiting. */
async function viaEdge(request: Request): Promise<Request> {
  const headers = withClientIp(request.headers, process.env.EDGE_PROXY_SECRET);
  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  return new Request(request.url, { method, headers, body, signal: request.signal });
}

export async function GET(request: Request) {
  return handler().GET(await viaEdge(request));
}

export async function POST(request: Request) {
  return handler().POST(await viaEdge(request));
}
