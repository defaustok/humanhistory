import { describe, expect, it } from "vitest";

import { addDays } from "./dates";
import { FIXTURE_DAYS, fixtureDay, fixtureIndex, fixtureLatest } from "./fixtures";
import { parseEssay, wordCount } from "./markdown";
import { FIXTURE_ESSAYS } from "./essays";

const NOW = new Date("2026-12-06T12:00:00Z");

describe("fixtures", () => {
  it("covers 90 days ending yesterday (UTC), ascending", () => {
    const idx = fixtureIndex(NOW);
    expect(idx).toHaveLength(FIXTURE_DAYS);
    expect(idx[idx.length - 1].date).toBe("2026-12-05");
    expect(idx[0].date).toBe(addDays("2026-12-05", -(FIXTURE_DAYS - 1)));
    for (let i = 1; i < idx.length; i++) expect(idx[i].date > idx[i - 1].date).toBe(true);
  });

  it("is deterministic and links neighbours", () => {
    const a = fixtureDay("2026-11-20", NOW)!;
    expect(fixtureDay("2026-11-20", NOW)).toEqual(a);
    expect(a.prev).toBe("2026-11-19");
    expect(a.next).toBe("2026-11-21");
    expect(fixtureLatest(NOW)!.next).toBeNull();
  });

  it("returns null outside the range", () => {
    expect(fixtureDay("2026-12-06", NOW)).toBeNull();
    expect(fixtureDay("2020-01-01", NOW)).toBeNull();
  });

  it("varies content: several essays, quiet days and a spread of significance", () => {
    const days = fixtureIndex(NOW).map((d) => fixtureDay(d.date, NOW)!);
    expect(new Set(days.map((d) => d.essay)).size).toBe(FIXTURE_ESSAYS.length);
    expect(days.some((d) => d.quiet_day)).toBe(true);
    for (const d of days) {
      expect(d.significance).toBeGreaterThanOrEqual(0);
      expect(d.significance).toBeLessThanOrEqual(100);
      expect(d.tags.length).toBeGreaterThanOrEqual(3);
      if (d.quiet_day) expect(d.significance).toBeLessThan(30);
    }
  });

  it("shows an entry on the date it was written for", () => {
    const own = FIXTURE_ESSAYS.find((e) => e.date === "2026-12-05")!;
    const latest = fixtureLatest(NOW)!;
    expect(latest.title).toBe(own.title);
    expect(latest.summary).toBe(own.summary);
    expect(fixtureIndex(NOW).at(-1)!.title).toBe(own.title);
  });

  it("ships essays of roughly 600 words, each with a short summary", () => {
    for (const e of FIXTURE_ESSAYS) {
      const n = wordCount(e.essay);
      expect(n).toBeGreaterThan(480);
      expect(n).toBeLessThan(760);
      expect(wordCount(e.summary)).toBeLessThanOrEqual(40);
    }
  });
});

describe("parseEssay", () => {
  it("splits paragraphs and joins soft line breaks", () => {
    const p = parseEssay("One line\ncontinues.\n\nSecond paragraph.");
    expect(p).toEqual([[{ text: "One line continues." }], [{ text: "Second paragraph." }]]);
  });

  it("supports italic and bold, and never interprets HTML", () => {
    const [p] = parseEssay("A *quiet* day, **not** <script>x</script> _really_.");
    expect(p).toEqual([
      { text: "A " },
      { text: "quiet", em: true },
      { text: " day, " },
      { text: "not", strong: true },
      { text: " <script>x</script> " },
      { text: "really", em: true },
      { text: "." },
    ]);
  });
});
