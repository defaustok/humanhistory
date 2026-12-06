import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  dateFromPath,
  dateParts,
  daysBetween,
  formatLong,
  isValidDate,
  nearestIndex,
  ordinalSuffix,
  tickLabels,
  todayUTC,
} from "./dates";

describe("isValidDate", () => {
  it("accepts real calendar days", () => {
    expect(isValidDate("2026-12-22")).toBe(true);
    expect(isValidDate("2024-02-29")).toBe(true);
  });
  it("rejects impossible or malformed days", () => {
    for (const v of ["2026-02-29", "2026-13-01", "2026-00-10", "2026-1-01", "26-01-01", "2026-01-01T00:00", "", null, 20260101]) {
      expect(isValidDate(v)).toBe(false);
    }
  });
});

describe("day arithmetic (UTC)", () => {
  it("adds days across month, year and DST boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30"); // EU DST change
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02"); // US DST change
  });
  it("counts days between two dates", () => {
    expect(daysBetween("2022-11-30", "2022-12-01")).toBe(1);
    expect(daysBetween("2026-01-01", "2025-01-01")).toBe(-365);
  });
  it("adds months and clamps to the month's length", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-10", -13)).toBe("2024-12-10");
  });
  it("derives today from the UTC clock", () => {
    expect(todayUTC(new Date("2026-12-06T23:59:59-05:00"))).toBe("2026-12-07");
  });
});

describe("formatting", () => {
  it("uses English ordinals, including the teens", () => {
    const cases: [number, string][] = [[1, "st"], [2, "nd"], [3, "rd"], [4, "th"], [11, "th"], [12, "th"], [13, "th"], [21, "st"], [22, "nd"], [23, "rd"], [31, "st"]];
    for (const [n, s] of cases) expect(ordinalSuffix(n)).toBe(s);
  });
  it("formats the long heading date", () => {
    expect(formatLong("2026-12-22")).toBe("22nd of December, 2026");
    expect(formatLong("2022-11-30")).toBe("30th of November, 2022");
    expect(formatLong("2027-01-01")).toBe("1st of January, 2027");
  });
  it("splits a date into parts with the weekday", () => {
    expect(dateParts("2026-12-22")).toEqual({ day: 22, suffix: "nd", month: "December", year: 2026, weekday: "Tuesday" });
  });
});

describe("tickLabels", () => {
  it("labels month changes with the month and year changes with the year", () => {
    const dates = ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-31", "2027-01-01", "2027-01-02"];
    expect(tickLabels(dates)).toEqual([null, null, "Dec", null, null, "2027", null]);
  });
  it("labels across gaps in the record", () => {
    expect(tickLabels(["2026-01-30", "2026-03-02"])).toEqual([null, "Mar"]);
  });
  it("labels the first day when it opens a month or a year", () => {
    expect(tickLabels(["2026-12-01", "2026-12-02"])).toEqual(["Dec", null]);
    expect(tickLabels(["2027-01-01", "2027-01-02"])).toEqual(["2027", null]);
    expect(tickLabels(["2022-11-30", "2022-12-01"])).toEqual([null, "Dec"]);
  });
});

describe("nearestIndex", () => {
  const dates = ["2026-01-01", "2026-01-02", "2026-01-10", "2026-01-11"];
  it("finds an exact date", () => {
    expect(nearestIndex(dates, "2026-01-10")).toBe(2);
  });
  it("picks the closest day for a gap, preferring the earlier one on a tie", () => {
    expect(nearestIndex(dates, "2026-01-04")).toBe(1);
    expect(nearestIndex(dates, "2026-01-08")).toBe(2);
    expect(nearestIndex(dates, "2026-01-06")).toBe(1);
  });
  it("clamps outside the range", () => {
    expect(nearestIndex(dates, "2025-06-01")).toBe(0);
    expect(nearestIndex(dates, "2027-06-01")).toBe(3);
    expect(nearestIndex([], "2026-01-01")).toBe(-1);
  });
});

describe("dateFromPath", () => {
  it("parses the day route", () => {
    expect(dateFromPath("/")).toBeNull();
    expect(dateFromPath(null)).toBeNull();
    expect(dateFromPath("/2026-12-05")).toBe("2026-12-05");
    expect(dateFromPath("/2026-12-05/")).toBe("2026-12-05");
    expect(dateFromPath("/2026-02-30")).toBe("invalid");
    expect(dateFromPath("/about")).toBe("invalid");
  });
});
