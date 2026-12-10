"use client";

import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { UI_LANGUAGE_HEADER } from "./email/copy";

/** The page's UI language, so the sign-in email arrives in it (lib/email/copy.ts). */
function addUILanguage<T extends { headers: Headers }>(request: T): T {
  if (typeof document !== "undefined") {
    const lang = document.documentElement.lang;
    if (lang) request.headers.set(UI_LANGUAGE_HEADER, lang);
  }
  return request;
}

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : undefined,
  basePath: "/api/auth",
  plugins: [emailOTPClient()],
  fetchOptions: { onRequest: addUILanguage },
});
