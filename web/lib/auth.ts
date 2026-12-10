import "server-only";

import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { Kysely, PostgresDialect } from "kysely";

import { ACCOUNT_MODEL, SESSION_MODEL, USER_MODEL, VERIFICATION_MODEL } from "./auth-models";
import { getPool } from "./db";
import { CODE_TTL_MINUTES, sendInBackground, sendSignInCode } from "./email";
import { emailLocaleFrom } from "./email/copy";
import { AUTH_ERRORS, GATED_AUTH_PATHS, normalizeEmail, signInRefusal } from "./invite";
import { isProductionRuntime } from "./runtime-env";
import { getTrustedOrigins } from "./trusted-origins";

const DAY = 24 * 60 * 60;

/** `users.is_active` for an address: null when there is no such user yet (a sign-up). */
async function isUserActive(email: string): Promise<boolean | null> {
  const { rows } = await getPool().query<{ is_active: boolean }>(
    "SELECT is_active FROM users WHERE lower(email) = $1 LIMIT 1",
    [normalizeEmail(email)],
  );
  return rows[0] ? rows[0].is_active : null;
}

async function isUserIdActive(userId: string): Promise<boolean> {
  const { rows } = await getPool().query<{ is_active: boolean }>("SELECT is_active FROM users WHERE id = $1", [userId]);
  return rows[0]?.is_active !== false;
}

function createAuth() {
  const baseURL = process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const db = new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool: getPool() }) });

  return betterAuth({
    appName: "Glyphier",
    baseURL,
    basePath: "/api/auth",
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: getTrustedOrigins(),
    database: { db, type: "postgres" },
    // The email code is the only way in: everything else better-auth ships is off.
    disabledPaths: [
      "/sign-up/email",
      "/sign-in/email",
      "/sign-in/social",
      "/link-social",
      "/unlink-account",
      "/callback/:id",
      "/request-password-reset",
      "/reset-password",
      "/reset-password/:token",
      "/change-password",
      "/verify-password",
      "/change-email",
      "/send-verification-email",
      "/verify-email",
      "/update-user",
      // Go owns account deletion (DELETE /v1/me, docs/API.md).
      "/delete-user",
      "/delete-user/callback",
      "/get-access-token",
      "/refresh-token",
      "/account-info",
      "/email-otp/verify-email",
      "/email-otp/check-verification-otp",
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/forget-password/email-otp",
      "/email-otp/request-email-change",
      "/email-otp/change-email",
    ],
    user: USER_MODEL,
    session: {
      ...SESSION_MODEL,
      expiresIn: 30 * DAY,
      updateAge: DAY,
      // The proxy resolves the session on every call; Go re-checks the token against Postgres anyway.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    account: ACCOUNT_MODEL,
    verification: VERIFICATION_MODEL,
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_TTL_MINUTES * 60,
        storeOTP: "hashed",
        disableSignUp: false,
        sendVerificationOTP: async ({ email, otp, type }, ctx) => {
          if (type !== "sign-in") return;
          const headers = ctx?.request?.headers ?? ctx?.headers;
          sendInBackground(sendSignInCode({ to: email, code: otp, locale: emailLocaleFrom(headers) }), "sign-in code email");
        },
      }),
      // Last, so the after-hooks before it have run when it copies Set-Cookie into Next's cookie store.
      nextCookies(),
    ],
    // In-memory, per process: fine for one web instance. Use secondaryStorage before scaling out.
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 100,
      customRules: {
        "/email-otp/*": { window: 300, max: 3 },
        "/sign-in/*": { window: 60, max: 5 },
      },
    },
    advanced: {
      database: { generateId: false },
      // Railway's edge sets X-Real-IP; X-Forwarded-For is the fallback.
      ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
    },
    hooks: {
      // The invite gate: refuse before a code is even created, and again when it's redeemed.
      before: createAuthMiddleware(async (ctx) => {
        if (!ctx.path || !GATED_AUTH_PATHS.has(ctx.path)) return;
        const email = typeof ctx.body?.email === "string" ? ctx.body.email : "";
        if (!email) return;
        const refusal = await signInRefusal(email, {
          allowList: process.env.ALLOWED_EMAILS,
          production: isProductionRuntime(),
          isActive: isUserActive,
        });
        if (refusal) throw APIError.from("FORBIDDEN", refusal);
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // A deactivated account gets no new session, however it got this far.
          before: async (session) => {
            if (!(await isUserIdActive(session.userId))) throw APIError.from("FORBIDDEN", AUTH_ERRORS.disabled);
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
const globalForAuth = globalThis as unknown as { __glyphierAuth?: Auth };

/** better-auth, created on first use so `next build` needs no database or secret. */
export function getAuth(): Auth {
  globalForAuth.__glyphierAuth ??= createAuth();
  return globalForAuth.__glyphierAuth;
}

export type ServerSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
