// Cloudflare Worker "glyphier-edge" on the route glyphier.com/*.
//
// Railway can't attach glyphier.com to the web service yet (the name is still claimed by an old
// project), so this Worker forwards every request to the service's Railway URL. It:
// - passes the visitor's IP in x-glyphier-client-ip plus a shared secret (binding PROXY_SECRET,
//   the same value as EDGE_PROXY_SECRET on Railway), because Railway would otherwise see
//   Cloudflare's address (web/lib/edge-proxy.ts);
// - rewrites redirects that name the Railway host back to glyphier.com.
// Remove it once the custom domain is attached on Railway.

const ORIGIN_HOST = "web-production-8970e395.up.railway.app";
const PUBLIC_HOST = "glyphier.com";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const upstream = new URL(url.pathname + url.search, `https://${ORIGIN_HOST}`);

    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("x-glyphier-client-ip");
    headers.delete("x-glyphier-proxy-secret");
    headers.set("x-forwarded-host", PUBLIC_HOST);
    headers.set("x-forwarded-proto", "https");
    const ip = request.headers.get("cf-connecting-ip");
    if (ip && env.PROXY_SECRET) {
      headers.set("x-glyphier-client-ip", ip);
      headers.set("x-glyphier-proxy-secret", env.PROXY_SECRET);
    }

    const method = request.method.toUpperCase();
    const response = await fetch(upstream, {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : request.body,
      redirect: "manual",
    });

    const out = new Response(response.body, response);
    const location = out.headers.get("location");
    if (location && location.includes(ORIGIN_HOST)) {
      out.headers.set("location", location.replaceAll(`https://${ORIGIN_HOST}`, `https://${PUBLIC_HOST}`));
    }
    return out;
  },
};
