import type { Dockpost } from "@dockpost/sdk";
import { describe, expect, it } from "vitest";

import { changeTemplates, named, ownLines, readTemplates, type Template } from "./templates";

const lines = (...texts: string[]) => texts.map((text) => ({ text, quote: text.startsWith("> ") }));

describe("the user's own part of a message", () => {
  it("ends above the signature", () => {
    expect(ownLines(lines("Hello", "", "See you", "", "Jane\nExample Ltd"), "Jane\nExample Ltd", false)).toBe(3);
  });

  it("ends above the original of an answer and the line that says who wrote it", () => {
    expect(ownLines(lines("Thanks", "", "", "On Monday, Sam wrote:", "> Hi"), "", true)).toBe(1);
    expect(ownLines(lines("Thanks", "", "Jane", "", "", "Forwarded", "From: Sam", "> Hi"), "Jane", true)).toBe(1);
  });

  it("keeps a quote the user wrote in a new message", () => {
    expect(ownLines(lines("As they say:", "> Less is more"), "", false)).toBe(2);
  });

  it("is nothing in an empty message", () => {
    expect(ownLines(lines("", "", "Jane"), "Jane", false)).toBe(0);
  });
});

describe("templates", () => {
  const store = (templates: unknown = null) => {
    let value = templates;
    return { storage: { get: async () => value, set: async (_: string, next: unknown) => void (value = next) } } as unknown as Dockpost;
  };
  const template = (name: string): Template => ({ name, subject: "", html: name });

  it("are kept by name, in order", async () => {
    const dockpost = store();
    expect(await readTemplates(dockpost)).toEqual([]);
    await changeTemplates(dockpost, (all) => [...all, template("offer")]);
    await changeTemplates(dockpost, (all) => [...all, template("Directions")]);
    expect((await readTemplates(dockpost)).map((t) => t.name)).toEqual(["Directions", "offer"]);
    expect(named(await readTemplates(dockpost), " Offer ")?.name).toBe("offer");
  });
});
