type EnvSource = Readonly<Record<string, string | undefined>>;

function originsOf(value: string): string[] {
  try {
    const url = new URL(value);
    const alternateHost = url.hostname.startsWith("www.") ? url.hostname.slice(4) : `www.${url.hostname}`;
    const port = url.port ? `:${url.port}` : "";
    return [url.origin, `${url.protocol}//${alternateHost}${port}`];
  } catch {
    return [];
  }
}

/**
 * Origins the web app is served from: BETTER_AUTH_URL and NEXT_PUBLIC_SITE_URL, each with its
 * `www.` twin. Shared by better-auth's `trustedOrigins` and the backend proxy's CSRF check.
 */
export function getTrustedOrigins(env: EnvSource = process.env): string[] {
  const configured = [env.BETTER_AUTH_URL, env.NEXT_PUBLIC_SITE_URL].filter((v): v is string => Boolean(v));
  return Array.from(new Set(configured.flatMap(originsOf)));
}
