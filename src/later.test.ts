import { describe, expect, it } from "vitest";

import { isLater, suggestions } from "./later";

describe("suggestions", () => {
  const offered = (now: string) => suggestions(new Date(now)).map((s) => [s.id, s.at.getDate(), s.at.getHours()]);

  it("offers the evening while it is ahead, tomorrow and Monday", () => {
    // 2026-12-30 is a Wednesday; the days run into the next month.
    expect(offered("2026-12-30T10:00")).toEqual([["evening", 30, 18], ["tomorrow", 31, 8], ["monday", 4, 8]]);
    expect(offered("2026-12-30T17:00")).toEqual([["tomorrow", 31, 8], ["monday", 4, 8]]);
  });

  it("offers Monday once on a Sunday, and the next one on a Monday", () => {
    expect(offered("2026-12-27T20:00")).toEqual([["tomorrow", 28, 8]]);
    expect(offered("2026-12-28T20:00")).toEqual([["tomorrow", 29, 8], ["monday", 4, 8]]);
  });
});

it("tells a chosen time from the seconds for an undo", () => {
  const now = Date.parse("2026-12-28T10:00:00Z");
  expect(isLater("2026-12-28T10:00:08Z", now)).toBe(false);
  expect(isLater("2026-12-28T11:00:00Z", now)).toBe(true);
  expect(isLater(null, now)).toBe(false);
});
