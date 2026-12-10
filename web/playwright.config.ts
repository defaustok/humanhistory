import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://localhost:${PORT}`;
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://humanhistory:humanhistory@localhost:54329/glyphier_web_e2e?sslmode=disable";

/**
 * End-to-end tests against `next start` (run `pnpm build` first) in fixture mode: no Go API,
 * a real better-auth database (glyphier_web_e2e, migrated with goose), and the dev mailbox
 * at /api/dev/last-code so tests can read sign-in codes.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    locale: "en-US",
    // The production build registers public/sw.js; tests talk to the network directly.
    serviceWorkers: "block",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, grepInvert: /@mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // A non-production runtime opens the dev mailbox; nothing leaks in from the shell.
    env: {
      NODE_ENV: "test",
      E2E_DEV_MAILBOX: "1",
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_URL: BASE_URL,
      BETTER_AUTH_SECRET: "e2e-only-secret-never-used-outside-playwright-0000",
      ALLOWED_EMAILS: "owner@glyphier.test,@e2e.glyphier.test",
      INTERNAL_API_URL: "",
      RESEND_API_KEY: "",
      FIXTURE_REFRESH_DELAY_MS: "1500",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
