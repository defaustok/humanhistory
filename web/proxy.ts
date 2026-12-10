import { type NextRequest, NextResponse } from "next/server";

/**
 * An optimistic check only: app pages without a better-auth session cookie go to sign-in.
 * The pages themselves verify the session (lib/server-session.ts); this just saves a render.
 */
const SESSION_COOKIE = /^(?:__Secure-)?better-auth[.-]session_token$/;

export function proxy(request: NextRequest) {
  const hasSession = request.cookies.getAll().some((c) => SESSION_COOKIE.test(c.name) && c.value);
  if (hasSession) return NextResponse.next();
  const url = request.nextUrl.clone();
  const returnTo = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  url.pathname = "/signin";
  url.search = "";
  url.searchParams.set("returnTo", returnTo);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/feed", "/feed/:path*", "/onboarding", "/onboarding/:path*", "/settings", "/settings/:path*"],
};
