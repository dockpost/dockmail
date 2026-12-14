import { describe, expect, it } from "vitest";

import { fromText, toText } from "./richtext";

describe("the plain-text alternative", () => {
  it("keeps lines, list items, quotes and link targets", () => {
    const html =
      "Hi <b>Joe</b>,<div><br></div><div>see <a href=\"https://example.com/a?b=1&amp;c=2\">the plan</a>:</div>" +
      "<ul><li>one</li><li><i>two</i></li></ul><blockquote>Shall we meet?<br>On Thursday</blockquote><div>Jane &amp; Co</div>";
    expect(toText(html)).toBe(
      "Hi Joe,\n\nsee the plan (https://example.com/a?b=1&c=2):\n\n- one\n- two\n\n> Shall we meet?\n> On Thursday\n\nJane & Co",
    );
  });

  it("shows a link whose text is its address once", () => {
    expect(toText('<a href="https://example.com">https://example.com</a>')).toBe("https://example.com");
    expect(toText('<a href="mailto:joe@example.com">joe@example.com</a>')).toBe("joe@example.com");
  });

  it("round-trips plain text", () => {
    const text = "Line one\nLine <two> & three";
    expect(toText(fromText(text))).toBe(text);
  });
});
