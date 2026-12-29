import type { Mailbox, Rule } from "@dockpost/sdk";
import { expect, it } from "vitest";

import { does, EMPTY, looksFor, texts } from "./rules";

const news: Mailbox = { id: "n", name: "News", parent: null, role: null, sortOrder: 0, total: 0, unread: 0 };

it("takes the texts between semicolons, each once", () => {
  expect(texts(" news@example.com; ;Hello, you;news@example.com")).toEqual(["news@example.com", "Hello, you"]);
  expect(texts(" ")).toEqual([]);
});

it("says in words what a rule looks for and does", () => {
  const rule: Rule = { ...EMPTY, from: ["news@", "press@"], subject: ["Offer"], moveTo: "n", markSeen: true };

  expect(looksFor(rule)).toBe("From contains “news@” or “press@” and Subject contains “Offer”");
  expect(does(rule, [news])).toBe("Move to News, Mark as read");
  expect(does(rule, [])).toContain("no longer there");
});
