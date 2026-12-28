import { describe, expect, it } from "vitest";

import { complete, formatRecipients, hue, initials, parseRecipients, typed } from "./addresses";

describe("recipients", () => {
  it("reads plain and named addresses and flags the rest", () => {
    expect(parseRecipients('jane@example.com; "Joe B" <joe@example.com>, nope')).toEqual({
      recipients: [
        { name: null, email: "jane@example.com" },
        { name: "Joe B", email: "joe@example.com" },
      ],
      invalid: ["nope"],
    });
  });

  it("writes them back the way they are typed", () => {
    const { recipients } = parseRecipients("Joe <joe@example.com>, jane@example.com");
    expect(formatRecipients(recipients)).toBe("Joe <joe@example.com>, jane@example.com");
  });

  it("keep a comma in a name", () => {
    const people = [{ name: "Doe, Jane", email: "jane@example.com" }, { name: 'Joe "B"', email: "joe@example.com" }];
    const written = formatRecipients(people);
    expect(written).toBe(`"Doe, Jane" <jane@example.com>, "Joe 'B'" <joe@example.com>`);
    expect(parseRecipients(written).recipients.map((r) => r.name)).toEqual(["Doe, Jane", "Joe 'B'"]);
  });

  it("complete the address being typed and leave the ones before it", () => {
    const completed = (input: string) => {
      const { from, text } = complete(input, { name: "Jo", email: "jo@example.com" });
      return input.slice(0, from) + text;
    };
    expect(completed("jo")).toBe("Jo <jo@example.com>, ");
    expect(completed('"Doe, Jane" <jane@example.com>, jo')).toBe('"Doe, Jane" <jane@example.com>, Jo <jo@example.com>, ');
    expect(completed("jo@example.org, jo")).toBe("jo@example.org, Jo <jo@example.com>, ");
    expect(typed("jane@example.com, ").words).toBe("");
    expect(typed("a@example.com, jo@example.co")).toEqual({ words: "jo@example.co", whole: true });
  });
});

describe("avatars", () => {
  it("take initials from the name, else the address", () => {
    expect(initials({ name: "Nikol Viktorova", email: "n@example.com" })).toBe("NV");
    expect(initials({ name: "ImmoScout24", email: "news@example.com" })).toBe("I");
    expect(initials({ name: "Jane Q. Public", email: "j@example.com" })).toBe("JP");
    expect(initials({ name: null, email: "kai@example.com" })).toBe("K");
    expect(initials(undefined)).toBe("?");
  });

  it("give one address one colour", () => {
    expect(hue("Jane@Example.com")).toBe(hue("jane@example.com"));
    expect(hue("jane@example.com")).not.toBe(hue("joe@example.com"));
  });
});
