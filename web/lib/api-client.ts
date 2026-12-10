import type { ApiErrorCode } from "./api-types";

/** The browser's way to the Go API: every call goes through the session-checking proxy. */
export const API_BASE = "/api/backend/v1";

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ApiErrorCode | "network" | "aborted" };

/**
 * One JSON call to the API. Never throws: network failures, aborts and error bodies all come
 * back as `{ ok: false }` with the API's error code, so every caller can render an error state.
 */
export async function api<T = unknown>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  init: { signal?: AbortSignal; keepalive?: boolean } = {},
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/${path.replace(/^\/+/, "")}`, {
      method,
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal: init.signal,
      keepalive: init.keepalive,
    });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === "AbortError";
    return { ok: false, status: 0, error: aborted ? "aborted" : "network" };
  }

  if (response.status === 204) return { ok: true, status: 204, data: undefined as T };
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  if (response.ok) return { ok: true, status: response.status, data: parsed as T };
  const code =
    parsed && typeof parsed === "object" && "error" in parsed && typeof parsed.error === "string"
      ? (parsed.error as ApiErrorCode)
      : response.status === 401
        ? "unauthorized"
        : "internal";
  return { ok: false, status: response.status, error: code };
}

/** Drops the offline copies of the feed (public/sw.js) so the next person on this device can't read them. */
export async function clearOfflineCache(): Promise<void> {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("glyphier-pages-")).map((k) => caches.delete(k)));
  } catch {
    // No Cache API (or blocked): nothing was cached either.
  }
}

/**
 * A full page load, on purpose: after sign-in, onboarding, sign-out or deletion the root layout
 * must render again (session, `<html lang>`, UI locale), which a client-side push wouldn't do.
 */
export function reloadTo(path: string): void {
  window.location.href = path;
}

/** Sends to the sign-in page when the session is gone, keeping the current page as the return target. */
export function redirectToSignIn(): void {
  const here = `${window.location.pathname}${window.location.search}`;
  reloadTo(`/signin?returnTo=${encodeURIComponent(here)}`);
}
