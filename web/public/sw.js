/* Glyphier service worker: a small offline shell, hand-written on purpose.
 *
 * - Static build assets, icons and fonts: cache first (their URLs are content-hashed or fixed).
 * - The feed's first page (GET /api/backend/v1/feed without a cursor) and the /feed page itself:
 *   network first, with the last good copy as the offline fallback.
 * - Never cached: auth (/api/auth, /signin), the dev mailbox, any non-GET request, and
 *   every other API call. Signing out clears these caches (lib/api-client.ts clearOfflineCache).
 */
const VERSION = "v1";
const SHELL = `glyphier-shell-${VERSION}`;
const PAGES = `glyphier-pages-${VERSION}`;
const SHELL_URLS = ["/manifest.webmanifest", "/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("glyphier-") && k !== SHELL && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isNeverCached(url) {
  return (
    url.pathname.startsWith("/api/auth") ||
    url.pathname.startsWith("/api/dev") ||
    url.pathname.startsWith("/signin") ||
    url.pathname === "/sw.js"
  );
}

function isStatic(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/icon.svg";
}

function isFeedHead(url) {
  return url.pathname === "/api/backend/v1/feed" && !url.searchParams.has("before");
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(SHELL);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    // Only real, same-origin successes: never a redirect to sign-in or an error page.
    if (response.ok && response.type === "basic" && !response.redirected) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isNeverCached(url)) return;

  if (isStatic(url)) {
    event.respondWith(cacheFirst(request));
  } else if (isFeedHead(url)) {
    event.respondWith(networkFirst(request));
  } else if (request.mode === "navigate" && url.pathname === "/feed") {
    event.respondWith(networkFirst(request));
  }
});
