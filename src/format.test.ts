import { describe, expect, it } from "vitest";

import { fileSize, inList, meetingTime, repeats, when } from "./format";

describe("fileSize", () => {
  it("picks the largest unit below the size", () => {
    expect(fileSize(512)).toBe("512 B");
    expect(fileSize(12 * 1024)).toBe("12 KB");
    expect(fileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("the time in the list", () => {
  it("names today and the days next to it, also across a change of the clocks", () => {
    const today = new Date(2026, 9, 26).getTime();
    const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 5).toISOString();
    expect(inList(at(26, 0), today)).toMatch(/^Today 12:05/);
    expect(inList(at(25, 0), today)).toMatch(/^Yesterday 12:05/);
    expect(inList(at(24, 23), today)).toBe(when(at(24, 23)));
    expect(inList(at(27, 1), today)).toMatch(/^Tomorrow 1:05/);
    expect(inList(at(28, 1), today)).toBe(when(at(28, 1)));
  });
});

describe("a meeting", () => {
  it("is on its last day, not on the one after", () => {
    const days = (start: string, end: string) => meetingTime({ allDay: true, start, end });
    expect(days("2027-02-02", "2027-02-03")).toBe("Tue, February 2, 2027");
    expect(days("2027-02-02", "2027-02-05")).toMatch(/Feb\w* 2\D.*Feb\w* 4, 2027$/);
    // Some calendars leave out the end.
    expect(days("2027-02-02", "2027-02-02")).toBe("Tue, February 2, 2027");
    const at = (hour: number) => new Date(2027, 1, 2, hour).toISOString();
    expect(meetingTime({ allDay: false, start: at(9), end: at(10) })).toMatch(/^Tue, February 2, 2027.* 9:00\D+10:00\sAM$/);
  });

  it("says how it repeats", () => {
    expect(repeats({ frequency: "weekly", interval: 1, count: null, until: null })).toBe("Weekly");
    expect(repeats({ frequency: "weekly", interval: 2, count: null, until: "2027-06-01" })).toBe("Every 2 weeks · until June 1, 2027");
    expect(repeats({ frequency: "daily", interval: 1, count: 10, until: null })).toBe("Daily · 10×");
  });
});
