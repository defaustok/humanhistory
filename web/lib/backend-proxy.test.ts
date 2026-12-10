import { describe, expect, it, vi } from "vitest";

import {
  buildDownstreamHeaders,
  buildUpstreamHeaders,
  type Caller,
  isSafePathSegment,
  proxyBackendRequest,
  type UpstreamRequest,
} from "./backend-proxy";
import { isCrossSiteMutation } from "./request-origin";
import { getTrustedOrigins } from "./trusted-origins";

const caller: Caller = { userId: "u1", email: "a@b.c", token: "raw-token", sessionCreatedAt: new Date().toISOString() };
const TRUSTED = ["https://glyphier.com"];

type Deps = Parameters<typeof proxyBackendRequest>[2];

function deps(overrides: Partial<Pick<Deps, "getCaller" | "forward">> = {}) {
  const forward = vi.fn(
    overrides.forward ??
      (async (req: UpstreamRequest) => {
        void req;
        return Response.json({ ok: true }, { headers: { "set-cookie": "evil=1", "x-trace": "abc" } });
      }),
  );
  return { getCaller: overrides.getCaller ?? vi.fn(async () => caller), forward, trustedOrigins: TRUSTED };
}

describe("buildUpstreamHeaders", () => {
  it("strips credentials, forwarding and hop-by-hop headers and sets the session token", () => {
    const source = new Headers({
      cookie: "better-auth.session_token=signed",
      authorization: "Bearer stolen",
      "x-session-token": "client-forged",
      "x-forwarded-for": "6.6.6.6",
      "x-forwarded-host": "evil.test",
      "x-real-ip": "6.6.6.6",
      forwarded: "for=6.6.6.6",
      connection: "keep-alive, x-custom-hop",
      "x-custom-hop": "1",
      "keep-alive": "timeout=5",
      "content-type": "application/json",
      accept: "application/json",
      "accept-language": "ru",
    });
    const out = buildUpstreamHeaders(source, "raw-token");
    expect(out.get("x-session-token")).toBe("raw-token");
    for (const name of ["cookie", "authorization", "x-forwarded-for", "x-forwarded-host", "x-real-ip", "forwarded", "x-custom-hop", "keep-alive"]) {
      expect(out.has(name), name).toBe(false);
    }
    expect(out.get("content-type")).toBe("application/json");
    expect(out.get("accept-language")).toBe("ru");
    expect(out.get("accept-encoding")).toBe("identity");
  });

  it("never passes Set-Cookie back to the browser", () => {
    const out = buildDownstreamHeaders(new Headers({ "set-cookie": "a=1", "content-type": "application/json", "content-length": "9" }));
    expect(out.has("set-cookie")).toBe(false);
    expect(out.has("content-length")).toBe(false);
    expect(out.get("content-type")).toBe("application/json");
    expect(out.get("cache-control")).toBe("no-store");
  });
});

describe("isSafePathSegment", () => {
  it.each(["..", ".", "", "a/b", "%2e%2e", "%2F", "a\\b", "x\u0000"])("rejects %j", (s) => {
    expect(isSafePathSegment(s)).toBe(false);
  });
  it("accepts ordinary segments", () => {
    expect(isSafePathSegment("feed")).toBe(true);
    expect(isSafePathSegment("501")).toBe(true);
  });
});

describe("CSRF check", () => {
  const req = (method: string, headers: Record<string, string>) => ({
    method,
    headers: new Headers(headers),
    url: "https://glyphier.com/api/backend/v1/feed/refresh",
  });

  it("lets safe methods through without an Origin", () => {
    expect(isCrossSiteMutation(req("GET", {}), TRUSTED)).toBe(false);
  });
  it("accepts a mutation from a trusted or own origin", () => {
    expect(isCrossSiteMutation(req("POST", { origin: "https://glyphier.com" }), TRUSTED)).toBe(false);
    expect(isCrossSiteMutation(req("POST", { origin: "https://glyphier.com" }), [])).toBe(false);
  });
  it("accepts a mutation without Origin only with Sec-Fetch-Site: same-origin", () => {
    expect(isCrossSiteMutation(req("POST", { "sec-fetch-site": "same-origin" }), TRUSTED)).toBe(false);
    expect(isCrossSiteMutation(req("POST", {}), TRUSTED)).toBe(true);
    expect(isCrossSiteMutation(req("DELETE", { "sec-fetch-site": "cross-site" }), TRUSTED)).toBe(true);
  });
  it("rejects a foreign Origin", () => {
    expect(isCrossSiteMutation(req("PUT", { origin: "https://evil.test" }), TRUSTED)).toBe(true);
  });
  it("derives trusted origins with www twins from the env", () => {
    expect(getTrustedOrigins({ BETTER_AUTH_URL: "https://glyphier.com", NEXT_PUBLIC_SITE_URL: "http://localhost:3000" })).toEqual([
      "https://glyphier.com",
      "https://www.glyphier.com",
      "http://localhost:3000",
      "http://www.localhost:3000",
    ]);
  });
});

describe("proxyBackendRequest", () => {
  const url = "https://glyphier.com/api/backend/v1/feed?interest=all";

  it("forwards with the session token and strips the response cookies", async () => {
    const d = deps();
    const res = await proxyBackendRequest(new Request(url, { headers: { cookie: "x=1" } }), ["v1", "feed"], d);
    expect(res.status).toBe(200);
    expect(res.headers.has("set-cookie")).toBe(false);
    expect(res.headers.get("x-trace")).toBe("abc");
    const forwarded = d.forward.mock.calls[0]![0];
    expect(forwarded.path).toBe("v1/feed");
    expect(forwarded.search).toBe("?interest=all");
    expect(forwarded.headers.get("x-session-token")).toBe("raw-token");
    expect(forwarded.headers.has("cookie")).toBe(false);
  });

  it("answers 401 without a session and never calls Go", async () => {
    const d = deps({ getCaller: vi.fn(async () => null) });
    const res = await proxyBackendRequest(new Request(url), ["v1", "feed"], d);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(d.forward).not.toHaveBeenCalled();
  });

  it("answers 403 to a cross-site mutation before looking up the session", async () => {
    const d = deps();
    const res = await proxyBackendRequest(
      new Request("https://glyphier.com/api/backend/v1/feed/refresh", { method: "POST", headers: { origin: "https://evil.test" } }),
      ["v1", "feed", "refresh"],
      d,
    );
    expect(res.status).toBe(403);
    expect(d.getCaller).not.toHaveBeenCalled();
  });

  it("passes a same-origin mutation body through", async () => {
    const d = deps();
    const res = await proxyBackendRequest(
      new Request("https://glyphier.com/api/backend/v1/me/tune", {
        method: "POST",
        headers: { origin: "https://glyphier.com", "content-type": "application/json" },
        body: JSON.stringify({ text: "less crypto" }),
      }),
      ["v1", "me", "tune"],
      d,
    );
    expect(res.status).toBe(200);
    const body = d.forward.mock.calls[0]![0].body!;
    expect(JSON.parse(new TextDecoder().decode(body))).toEqual({ text: "less crypto" });
  });

  it("passes a 202 and its body through for polling", async () => {
    const d = deps({ forward: vi.fn(async () => Response.json({ status: "deferred" }, { status: 202 })) });
    const res = await proxyBackendRequest(new Request("https://glyphier.com/api/backend/v1/feed/501/explainer"), ["v1", "feed", "501", "explainer"], d);
    expect(res.status).toBe(202);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ status: "deferred" });
    expect(d.forward.mock.calls[0]![0].path).toBe("v1/feed/501/explainer");
  });

  it("answers a 204 with a null body even when upstream sends bytes", async () => {
    const d = deps({ forward: vi.fn(async () => new Response(null, { status: 204, headers: { "x-trace": "t" } })) });
    const res = await proxyBackendRequest(new Request("https://glyphier.com/api/backend/v1/interests/12/briefing"), ["v1", "interests", "12", "briefing"], d);
    expect(res.status).toBe(204);
    expect(res.body).toBeNull();
    expect(res.headers.get("x-trace")).toBe("t");

    // A misbehaving upstream body on 204 is dropped, not streamed.
    const noisy = { status: 204, headers: new Headers(), body: new Response("oops").body } as unknown as Response;
    const dropped = await proxyBackendRequest(new Request("https://glyphier.com/api/backend/v1/interests/12/briefing"), ["v1", "interests", "12", "briefing"], deps({ forward: vi.fn(async () => noisy) }));
    expect(dropped.status).toBe(204);
    expect(dropped.body).toBeNull();
  });

  it("only proxies /v1 paths", async () => {
    const res = await proxyBackendRequest(new Request("https://glyphier.com/api/backend/healthz"), ["healthz"], deps());
    expect(res.status).toBe(404);
  });

  it("maps upstream failures to 502", async () => {
    const d = deps({ forward: vi.fn(async () => Promise.reject(new Error("ECONNREFUSED"))) });
    const res = await proxyBackendRequest(new Request(url), ["v1", "feed"], d);
    expect(res.status).toBe(502);
  });
});
