/**
 * The invite gate (docs/PLAN.md §1.6): the prototype is invite-only.
 *
 * `ALLOWED_EMAILS` is a comma-separated list, matched case-insensitively. An entry that
 * starts with "@" admits a whole domain ("@example.com"). An empty list admits everyone
 * in development and no one in production.
 */
export type AllowList = { emails: Set<string>; domains: Set<string> };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function parseAllowList(raw: string | undefined | null): AllowList {
  const emails = new Set<string>();
  const domains = new Set<string>();
  for (const part of (raw ?? "").split(/[,\s]+/)) {
    const entry = normalizeEmail(part);
    if (!entry) continue;
    if (entry.startsWith("@")) {
      if (entry.length > 1) domains.add(entry.slice(1));
    } else {
      emails.add(entry);
    }
  }
  return { emails, domains };
}

export function isInvited(email: string, allowList: AllowList, production: boolean): boolean {
  if (allowList.emails.size === 0 && allowList.domains.size === 0) return !production;
  const normalized = normalizeEmail(email);
  if (allowList.emails.has(normalized)) return true;
  const at = normalized.lastIndexOf("@");
  return at > 0 && allowList.domains.has(normalized.slice(at + 1));
}

/** Auth endpoints that start or finish a sign-in for an address given in the body. */
export const GATED_AUTH_PATHS: ReadonlySet<string> = new Set(["/email-otp/send-verification-otp", "/sign-in/email-otp"]);
