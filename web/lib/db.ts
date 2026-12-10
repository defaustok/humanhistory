import "server-only";

import { Pool } from "pg";

/**
 * The web app's one Postgres pool (better-auth's tables and the invite gate's lookups).
 * Lazily created so `next build` never needs DATABASE_URL.
 */
const globalForPool = globalThis as unknown as { __glyphierPool?: Pool };

function sslFor(url: string): false | { rejectUnauthorized: boolean } {
  if (/sslmode=disable/.test(url) || /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url)) return false;
  // Railway's private network: TLS without a CA we can pin.
  if (/\.railway\.internal[:/]/.test(url)) return false;
  return { rejectUnauthorized: false };
}

export function getPool(): Pool {
  if (globalForPool.__glyphierPool) return globalForPool.__glyphierPool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for better-auth");
  const pool = new Pool({ connectionString: url, ssl: sslFor(url), max: 10 });
  globalForPool.__glyphierPool = pool;
  return pool;
}
