import type { Email } from "@dockpost/sdk";
import { describe, expect, it } from "vitest";

import { byAccount, idOf, join, owned, plain } from "./joined";

const mail = (account: string, id: string, hour: number, thread = id, mailbox = "in") =>
  owned(account, { id, thread, mailboxes: [mailbox], receivedAt: new Date(Date.UTC(2027, 0, 1, hour)).toISOString() } as Email);
const isHere = (e: Email) => e.mailboxes.includes("in");

describe("inboxes of several accounts", () => {
  const jane = [mail("jane", "1", 9), mail("jane", "2", 7), mail("jane", "3", 5)];
  const sam = [mail("sam", "1", 8, "t"), mail("sam", "9", 12, "t", "sent"), mail("sam", "2", 6)];

  it("are one list, newest first, with a conversation in the place of its newest message here", () => {
    const { emails, more } = join([jane, sam], 10, (e) => e.thread, isHere);
    expect(emails.map((e) => e.id)).toEqual(["jane/1", "sam/1", "sam/9", "jane/2", "sam/2", "jane/3"]);
    expect(more).toBe(false);
  });

  it("stop after the rows that were asked for", () => {
    const { emails, more } = join([jane, sam], 2, (e) => e.thread, isHere);
    expect(emails.map((e) => e.id)).toEqual(["jane/1", "sam/1", "sam/9"]);
    expect(more).toBe(true);
  });

  it("put a message that was snoozed where it came back", () => {
    const back = { ...mail("sam", "5", 1), snoozedUntil: "2027-01-01T10:00:00Z" };
    expect(join([jane, [back]], 1, (e) => e.id, isHere).emails.map((e) => e.id)).toEqual(["sam/5"]);
  });

  it("keep equal IDs of two accounts apart, and give each account its own back", () => {
    const groups = byAccount([jane[0]!, sam[0]!]);
    expect([...groups].map(([account, mails]) => [account, mails.map(idOf)])).toEqual([["jane", ["1"]], ["sam", ["1"]]]);
    expect(plain(sam[0]!)).toMatchObject({ id: "1", thread: "t" });
    expect(plain(sam[0]!)).not.toHaveProperty("account");
  });
});
