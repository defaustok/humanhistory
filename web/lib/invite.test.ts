import { describe, expect, it, vi } from "vitest";

import { AUTH_ERRORS, isInvited, isSignupOpen, parseAllowList, signInRefusal } from "./invite";
import { isProductionRuntime, runtimeNodeEnv } from "./runtime-env";

describe("invite gate", () => {
  it("matches listed emails case-insensitively", () => {
    const list = parseAllowList(" Owner@Glyphier.com , friend@example.org");
    expect(isInvited("owner@glyphier.com", list, true)).toBe(true);
    expect(isInvited("  FRIEND@example.ORG ", list, true)).toBe(true);
    expect(isInvited("stranger@example.org", list, true)).toBe(false);
  });

  it("admits a whole domain with an @domain entry", () => {
    const list = parseAllowList("@team.test");
    expect(isInvited("anyone@team.test", list, true)).toBe(true);
    expect(isInvited("anyone@sub.team.test", list, true)).toBe(false);
    expect(isInvited("team.test@evil.test", list, true)).toBe(false);
  });

  it("an empty list is open in development and closed in production", () => {
    const empty = parseAllowList("");
    expect(isInvited("x@y.z", empty, false)).toBe(true);
    expect(isInvited("x@y.z", empty, true)).toBe(false);
    expect(isInvited("x@y.z", parseAllowList(undefined), true)).toBe(false);
  });

  it("refuses the uninvited without asking the database", async () => {
    const isActive = vi.fn(async () => true);
    expect(await signInRefusal("x@y.z", { allowList: "a@b.c", production: true, isActive })).toBe(AUTH_ERRORS.notInvited);
    expect(isActive).not.toHaveBeenCalled();
  });

  it("refuses an inactive user and admits a new or active one", async () => {
    const deps = (active: boolean | null) => ({ allowList: "a@b.c", production: true, isActive: async () => active });
    expect(await signInRefusal("a@b.c", deps(false))).toBe(AUTH_ERRORS.disabled);
    expect(await signInRefusal("a@b.c", deps(true))).toBeNull();
    expect(await signInRefusal("a@b.c", deps(null))).toBeNull();
  });

  it("reads NODE_ENV at runtime, defaulting to production", () => {
    expect(runtimeNodeEnv({})).toBe("production");
    expect(isProductionRuntime({ NODE_ENV: "test" })).toBe(false);
    expect(isProductionRuntime({ NODE_ENV: "production" })).toBe(true);
  });
});

describe("open sign-up", () => {
  it("'*' admits every address, even in production", () => {
    const open = parseAllowList("*");
    expect(open.open).toBe(true);
    expect(isInvited("anyone@example.org", open, true)).toBe(true);
    expect(isSignupOpen("*")).toBe(true);
    expect(isSignupOpen(" owner@glyphier.test , * ")).toBe(true);
  });

  it("stays closed without '*'", () => {
    expect(isSignupOpen("")).toBe(false);
    expect(isSignupOpen("@glyphier.test")).toBe(false);
    expect(isInvited("anyone@example.org", parseAllowList(""), true)).toBe(false);
  });
});
