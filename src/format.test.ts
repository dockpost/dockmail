import { describe, expect, it } from "vitest";

import { fileSize, inList, when } from "./format";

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
