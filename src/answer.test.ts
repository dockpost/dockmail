import { describe, expect, it } from "vitest";

import { answerFrom, answerTo, prefixed, quote } from "./answer";
import { toText } from "./richtext";

const at = (email: string) => ({ name: null, email });
const [me, sam, joe, ann] = [at("jane@example.com"), at("sam@example.org"), at("joe@example.org"), at("ann@example.org")];
const known = { to: [{ name: "Jane", email: "Jane@Example.com" }, joe], cc: [ann, sam], bcc: [], replyTo: [] };

describe("whom an answer goes to", () => {
  it("is the sender, or where they want answers", () => {
    expect(answerTo({ from: [sam], to: [me] }, known, [me.email], false)).toEqual({ to: [sam], cc: [] });
    expect(answerTo({ from: [sam], to: [me] }, { ...known, replyTo: [ann] }, [me.email], false).to).toEqual([ann]);
  });

  it("is everyone but the user, each once, when answering all", () => {
    expect(answerTo({ from: [sam], to: [] }, known, [me.email], true)).toEqual({ to: [sam, joe], cc: [ann] });
  });

  it("is whom the user's own message was for", () => {
    expect(answerTo({ from: [me], to: [joe] }, null, [me.email], false).to).toEqual([joe]);
    expect(answerTo({ from: [me], to: [me] }, null, [me.email], false).to).toEqual([me]);
  });
});

describe("the address an answer is from", () => {
  const mine = ["jane@example.com", "sales@example.com", "info@example.com"];

  it("is the one the message was sent to, copies included", () => {
    expect(answerFrom({ from: [sam], to: [at("Sales@Example.com")] }, null, mine)).toBe("sales@example.com");
    expect(answerFrom({ from: [sam], to: [joe] }, { ...known, to: [joe], cc: [at("info@example.com")] }, mine)).toBe("info@example.com");
  });

  it("is the one the user wrote from, and none if the message came through a list", () => {
    expect(answerFrom({ from: [at("sales@example.com")], to: [me] }, null, mine)).toBe("sales@example.com");
    expect(answerFrom({ from: [sam], to: [joe] }, null, mine)).toBeUndefined();
  });

  it("leaves out every address of the user when answering all", () => {
    const all = { ...known, cc: [at("sales@example.com"), ann] };
    expect(answerTo({ from: [sam], to: [] }, all, mine, true)).toEqual({ to: [sam, joe], cc: [ann] });
  });
});

describe("the original in an answer", () => {
  it("follows its introduction, as a quote in the plain text too", () => {
    const html = quote(["On Monday, <Sam> wrote:"], { html: "<p>Hello\n there</p> <blockquote><p>Hi</p></blockquote>", text: null });
    expect(toText(`Yes!${html}`)).toBe("Yes!\n\nOn Monday, <Sam> wrote:\n\n> Hello there\n>\n> > Hi");
  });

  it("keeps the lines and indents of a plain-text message, and never its markup", () => {
    expect(toText(quote([], { html: null, text: "if x:\n    <b>" }))).toBe("> if x:\n>     <b>");
  });
});

it("a subject gets its prefix once", () => {
  expect(prefixed("Lunch", "Re:", /^(re|aw):/i)).toBe("Re: Lunch");
  expect(prefixed("AW: Lunch", "Re:", /^(re|aw):/i)).toBe("AW: Lunch");
});
