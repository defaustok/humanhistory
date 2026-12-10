import { forwardToBackend } from "@/lib/backend";
import { proxyBackendRequest } from "@/lib/backend-proxy";
import { getCallerFromHeaders } from "@/lib/server-session";

/** Same-origin gateway to the private Go API (docs/API.md). */
async function handle(request: Request, context: RouteContext<"/api/backend/[...path]">) {
  const { path } = await context.params;
  return proxyBackendRequest(request, path, { getCaller: getCallerFromHeaders, forward: forwardToBackend });
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
