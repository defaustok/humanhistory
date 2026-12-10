/**
 * NODE_ENV as the running process sees it.
 *
 * `next build` inlines `process.env.NODE_ENV` as "production" into every bundle, so a
 * production build can't tell a real deploy from the e2e server by that expression.
 * The e2e server runs `next start` with NODE_ENV=test; code that must tell them apart
 * (the dev mailbox, the invite gate's empty-list default, the email transport) reads the
 * value through a computed key, which the bundler leaves alone.
 */
export function runtimeNodeEnv(env: Record<string, string | undefined> = process.env): string {
  const key = ["NODE", "ENV"].join("_");
  return env[key] || "production";
}

export function isProductionRuntime(env: Record<string, string | undefined> = process.env): boolean {
  return runtimeNodeEnv(env) === "production";
}
