import { describe, expectTypeOf, it } from "vitest";

import type { Briefing, Consequence, Explainer, FeedItem, Horizon, Likelihood, NextStep, Pending, Trend } from "./api-types";

/** Compile-time checks that the types match docs/API.md; `pnpm typecheck` fails when they drift. */
describe("API types", () => {
  it("FeedItem carries the understanding fields and no longer the old body", () => {
    expectTypeOf<FeedItem>().not.toHaveProperty("body");
    expectTypeOf<FeedItem>().not.toHaveProperty("focus");
    expectTypeOf<FeedItem["bottom_line"]>().toEqualTypeOf<string>();
    expectTypeOf<FeedItem["for_you"]>().toEqualTypeOf<string>();
    expectTypeOf<FeedItem["next"]>().toEqualTypeOf<NextStep[]>();
    expectTypeOf<FeedItem["what_changed"]>().toEqualTypeOf<string | null>();
    expectTypeOf<FeedItem["explainer"]>().toEqualTypeOf<"ready" | "preparing" | "pending">();
    expectTypeOf<FeedItem["source_count"]>().toEqualTypeOf<number>();
  });

  it("consequences are labelled with the contract's enums", () => {
    expectTypeOf<NextStep>().toEqualTypeOf<{ text: string; horizon: Horizon; likelihood: Likelihood }>();
    expectTypeOf<Horizon>().toEqualTypeOf<"days" | "weeks" | "months" | "years">();
    expectTypeOf<Likelihood>().toEqualTypeOf<"likely" | "possible" | "unlikely">();
    expectTypeOf<Consequence>().toExtend<NextStep>();
    expectTypeOf<Consequence["who"]>().toEqualTypeOf<string>();
    expectTypeOf<Explainer["consequences"]>().toEqualTypeOf<Consequence[]>();
  });

  it("explainers and briefings have the contract's nullable fields", () => {
    expectTypeOf<Explainer["what_changed"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Explainer["terms"][number]>().toEqualTypeOf<{ term: string; plain: string }>();
    expectTypeOf<Briefing["forces"][number]["trend"]>().toEqualTypeOf<Trend>();
    expectTypeOf<Trend>().toEqualTypeOf<"rising" | "steady" | "easing">();
    expectTypeOf<Briefing["forces"][number]["stories"][number]["item_id"]>().toEqualTypeOf<number | null>();
    expectTypeOf<Pending["status"]>().toEqualTypeOf<"preparing" | "deferred">();
  });
});
