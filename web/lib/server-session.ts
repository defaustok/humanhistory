import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import type { Catalog, Me } from "./api-types";
import { getAuth, type ServerSession } from "./auth";
import { backendJSON } from "./backend";
import type { Caller } from "./backend-proxy";
import { CATALOG } from "./catalog";
import { type Locale, localeFromAcceptLanguage, uiLocaleOf } from "./i18n";

export function callerOf(session: ServerSession): Caller | null {
  const token = session.session?.token;
  if (!token) return null;
  return {
    userId: session.user.id,
    email: session.user.email,
    token,
    sessionCreatedAt: new Date(session.session.createdAt).toISOString(),
  };
}

/** The proxy's session lookup: the better-auth session for these request headers, as a Caller. */
export async function getCallerFromHeaders(requestHeaders: Headers): Promise<Caller | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  return session ? callerOf(session) : null;
}

function hasSessionCookie(cookieHeader: string | null): boolean {
  return /(?:^|;\s*)(?:__Secure-)?better-auth[.-]session_token=/.test(cookieHeader ?? "");
}

/** The current request's caller, once per render. Skips the auth lookup when there is no session cookie. */
export const getCaller = cache(async (): Promise<Caller | null> => {
  const h = await headers();
  if (!hasSessionCookie(h.get("cookie"))) return null;
  try {
    return await getCallerFromHeaders(new Headers(h));
  } catch (error) {
    console.error("[auth] session lookup failed:", error instanceof Error ? error.message : error);
    return null;
  }
});

export type Viewer = { caller: Caller; me: Me };

/** The signed-in viewer with their profile and interests, or null (signed out, or the API refused the session). */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const caller = await getCaller();
  if (!caller) return null;
  const { status, data } = await backendJSON<Me>(caller, "GET", "v1/me");
  if (status !== 200 || !data) return null;
  return { caller, me: data };
});

export const getCatalog = cache(async (caller: Caller): Promise<Catalog> => {
  const { status, data } = await backendJSON<Catalog>(caller, "GET", "v1/topics");
  return status === 200 && data ? data : CATALOG;
});

/** The UI locale: the profile's language once there is one, else the browser's. */
export const getLocale = cache(async (): Promise<Locale> => {
  const viewer = await getViewer();
  if (viewer?.me.profile) return uiLocaleOf(viewer.me.profile.language);
  const h = await headers();
  return localeFromAcceptLanguage(h.get("accept-language"));
});

/** One clock reading per request, so every server component times relative labels against the same instant. */
export const getRequestTime = cache((): number => Date.now());

export async function getAcceptLanguage(): Promise<string> {
  return (await headers()).get("accept-language") ?? "";
}

export function isOnboarded(me: Me): boolean {
  return Boolean(me.profile?.onboarded);
}
