import { describe, expect, it } from "vitest";

import { CLIENT_IP_HEADER, PROXY_SECRET_HEADER, proxiedClientIp, withClientIp } from "./edge-proxy";

const SECRET = "s3cret-s3cret-s3cret-s3cret";

function headers(init: Record<string, string>) {
  return new Headers(init);
}

describe("edge proxy client IP", () => {
  it("trusts the client IP only with the right secret", () => {
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "203.0.113.7", [PROXY_SECRET_HEADER]: SECRET }), SECRET)).toBe("203.0.113.7");
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "203.0.113.7", [PROXY_SECRET_HEADER]: "wrong-wrong-wrong-wrong-xx" }), SECRET)).toBeNull();
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "203.0.113.7" }), SECRET)).toBeNull();
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "203.0.113.7", [PROXY_SECRET_HEADER]: SECRET }), undefined)).toBeNull();
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "203.0.113.7", [PROXY_SECRET_HEADER]: "short" }), "short")).toBeNull();
  });

  it("accepts IPv6 and rejects junk", () => {
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "2001:db8::1", [PROXY_SECRET_HEADER]: SECRET }), SECRET)).toBe("2001:db8::1");
    expect(proxiedClientIp(headers({ [CLIENT_IP_HEADER]: "1.2.3.4, 5.6.7.8", [PROXY_SECRET_HEADER]: SECRET }), SECRET)).toBeNull();
  });

  it("rewrites x-real-ip for proxied requests and always drops the proxy headers", () => {
    const proxied = withClientIp(headers({ "x-real-ip": "172.70.1.1", [CLIENT_IP_HEADER]: "203.0.113.7", [PROXY_SECRET_HEADER]: SECRET }), SECRET);
    expect(proxied.get("x-real-ip")).toBe("203.0.113.7");
    expect(proxied.get(PROXY_SECRET_HEADER)).toBeNull();
    expect(proxied.get(CLIENT_IP_HEADER)).toBeNull();

    const forged = withClientIp(headers({ "x-real-ip": "198.51.100.9", [CLIENT_IP_HEADER]: "203.0.113.7" }), SECRET);
    expect(forged.get("x-real-ip")).toBe("198.51.100.9");
    expect(forged.get(CLIENT_IP_HEADER)).toBeNull();
  });
});
