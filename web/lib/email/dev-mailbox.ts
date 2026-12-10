/**
 * The development mailbox: when Resend isn't configured outside production, sign-in codes
 * land here (and in the server console). Playwright reads them through /api/dev/last-code.
 * Kept on globalThis so route handlers in separate bundles share one mailbox.
 */
type Entry = { code: string; at: number };

const store = globalThis as unknown as { __glyphierDevMailbox?: Map<string, Entry> };

function mailbox(): Map<string, Entry> {
  store.__glyphierDevMailbox ??= new Map();
  return store.__glyphierDevMailbox;
}

export function recordDevCode(email: string, code: string, now = Date.now()): void {
  const box = mailbox();
  box.set(email.trim().toLowerCase(), { code, at: now });
  if (box.size > 1000) {
    const oldest = [...box.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) box.delete(oldest[0]);
  }
}

export function lastDevCode(email: string): Entry | null {
  return mailbox().get(email.trim().toLowerCase()) ?? null;
}

/** The mailbox route is open only on a non-production server started with E2E_DEV_MAILBOX=1. */
export function isDevMailboxOpen(env: Record<string, string | undefined>, production: boolean): boolean {
  return !production && env.E2E_DEV_MAILBOX === "1";
}
