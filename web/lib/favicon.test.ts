import { describe, expect, it } from "vitest";

import { monogramSvg, normalizeDomain } from "./favicon";
import { faviconUrl } from "./format";
import { buildPreview } from "./landing-preview";

describe("favicon route helpers", () => {
  it("accepts plain hostnames and strips www", () => {
    expect(normalizeDomain("www.Yonhap.co.kr")).toBe("yonhap.co.kr");
    expect(normalizeDomain("xn--80aswg.xn--p1ai")).toBe("xn--80aswg.xn--p1ai");
  });

  it("rejects anything that isn't a bare hostname", () => {
    for (const bad of ["", null, "localhost", "127.0.0.1", "evil.com/../x", "a.com?x=1", "user@host.com", "-bad.com", "a..com", "a.com:8080"]) {
      expect(normalizeDomain(bad)).toBeNull();
    }
  });

  it("draws a letter monogram with nothing but the validated first character", () => {
    expect(monogramSvg("rg.ru")).toContain(">R</text>");
    expect(monogramSvg(null)).toContain(">·</text>");
    expect(monogramSvg("rg.ru")).not.toContain("<script");
  });

  it("points cards at our own route, never a third party", () => {
    expect(faviconUrl("aa.com.tr")).toBe("/api/favicon?d=aa.com.tr");
  });
});

describe("landing preview", () => {
  it("credits its invented sample stories to generic sources only", () => {
    for (const locale of ["en", "ru"] as const) {
      for (const item of buildPreview(locale, Date.parse("2026-12-10T12:00:00Z")).items) {
        expect(item.sources.length).toBeGreaterThan(0);
        for (const source of item.sources) {
          expect(source.domain).toBe("");
          expect(source.url.startsWith("#sample-source-")).toBe(true);
        }
      }
    }
  });
});
