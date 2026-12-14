import { describe, expect, it } from "vitest";

import { fileSize } from "./format";

describe("fileSize", () => {
  it("picks the largest unit below the size", () => {
    expect(fileSize(512)).toBe("512 B");
    expect(fileSize(12 * 1024)).toBe("12 KB");
    expect(fileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});
