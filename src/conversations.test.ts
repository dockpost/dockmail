import { describe, expect, it } from "vitest";

import { afterMove, entriesOf, rowsOf, writers } from "./conversations";
import type { Mail } from "./joined";

const email = (id: string, thread: string, mailbox: string, from = "sam@example.org", name: string | null = "Sam") =>
  ({ id, thread, mailboxes: [mailbox], from: [{ name, email: from }] }) as Mail;

const isHere = (e: Mail) => e.mailboxes.includes("inbox");
const mail = [
  email("3", "a", "inbox"),
  email("2", "a", "sent", "jane@example.com", null),
  email("1", "a", "inbox", "alex@example.com", "Alex Example"),
  email("9", "b", "inbox"),
];
const keys = (emails: Mail[], expanded: string[] = []) => entriesOf(rowsOf(emails, isHere, true), expanded).map((e) => e.key);

describe("conversations", () => {
  it("are one row, which stands for the messages in the open folder", () => {
    const [first] = entriesOf(rowsOf(mail, isHere, true), []);
    expect(keys(mail)).toEqual(["c-a", "m-9"]);
    expect(first!.emails.map((e) => e.id)).toEqual(["3", "1"]);
    expect(keys(mail, ["c-a"])).toEqual(["c-a", "m-3", "m-2", "m-1", "m-9"]);
  });

  it("are led by the newest message in the open folder, not by the user's own answer", () => {
    const [row] = rowsOf(mail.slice(1), isHere, true);
    expect(row!.lead.id).toBe("1");
  });

  it("can be turned off", () => {
    expect(rowsOf([mail[0]!, mail[2]!], isHere, false).map((r) => r.key)).toEqual(["m-3", "m-1"]);
  });

  it("name who wrote, in the order they joined", () => {
    expect(writers(mail.slice(0, 3), ["Jane@example.com"], "me")).toBe("Alex, me, Sam");
    expect(writers([mail[2]!], ["jane@example.com"], "me")).toBe("Alex Example");
  });

  it("stay while a message is left in the open folder", () => {
    const one = afterMove(mail, [mail[0]!], isHere, () => "archive");
    expect(keys(one, ["c-a"])).toEqual(["c-a", "m-3", "m-2", "m-1", "m-9"]);
    expect(rowsOf(one, isHere, true)[0]!.lead.id).toBe("1");
    expect(keys(afterMove(mail, [mail[0]!], isHere, () => null), ["c-a"])).toEqual(["c-a", "m-2", "m-1", "m-9"]);
    expect(keys(afterMove(mail, [mail[0]!, mail[2]!], isHere, () => "archive"))).toEqual(["m-9"]);
  });
});
