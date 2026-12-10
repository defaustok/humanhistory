/**
 * The invite gate (docs/PLAN.md §1.6): the prototype is invite-only.
 *
 * `ALLOWED_EMAILS` is a comma-separated list, matched case-insensitively. An entry that
 * starts with "@" admits a whole domain ("@example.com"), and "*" opens sign-up to everyone.
 * An empty list admits everyone in development and no one in production.
 */
export type AllowList = { emails: Set<string>; domains: Set<string>; open: boolean };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function parseAllowList(raw: string | undefined | null): AllowList {
  const emails = new Set<string>();
  const domains = new Set<string>();
  let open = false;
  for (const part of (raw ?? "").split(/[,\s]+/)) {
    const entry = normalizeEmail(part);
    if (!entry) continue;
    if (entry === "*") {
      open = true;
    } else if (entry.startsWith("@")) {
      if (entry.length > 1) domains.add(entry.slice(1));
    } else {
      emails.add(entry);
    }
  }
  return { emails, domains, open };
}

export function isInvited(email: string, allowList: AllowList, production: boolean): boolean {
  if (allowList.open) return true;
  if (allowList.emails.size === 0 && allowList.domains.size === 0) return !production;
  const normalized = normalizeEmail(email);
  if (allowList.emails.has(normalized)) return true;
  const at = normalized.lastIndexOf("@");
  return at > 0 && allowList.domains.has(normalized.slice(at + 1));
}

/** True when anyone may sign up (`ALLOWED_EMAILS=*`): the landing then drops its invite wording. */
export function isSignupOpen(raw: string | undefined | null): boolean {
  return parseAllowList(raw).open;
}

/** Auth endpoints that start or finish a sign-in for an address given in the body. */
export const GATED_AUTH_PATHS: ReadonlySet<string> = new Set(["/email-otp/send-verification-otp", "/sign-in/email-otp"]);

/** Error codes the sign-in page understands (components/auth/SignInForm.tsx). */
export const AUTH_ERRORS = {
  notInvited: { code: "NOT_INVITED", message: "This email isn't invited yet." },
  disabled: { code: "ACCOUNT_DISABLED", message: "This account is disabled." },
} as const;

export type SignInRefusal = (typeof AUTH_ERRORS)[keyof typeof AUTH_ERRORS];

/**
 * null when the address may sign in, else why not: not on the allowlist, or a user whose
 * `is_active` is false. `isActive` answers null for an address with no user yet (a sign-up).
 */
export async function signInRefusal(
  email: string,
  deps: { allowList: string | undefined; production: boolean; isActive: (email: string) => Promise<boolean | null> },
): Promise<SignInRefusal | null> {
  if (!isInvited(email, parseAllowList(deps.allowList), deps.production)) return AUTH_ERRORS.notInvited;
  if ((await deps.isActive(email)) === false) return AUTH_ERRORS.disabled;
  return null;
}
