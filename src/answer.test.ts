import { describe, expect, it } from "vitest";

import { answerTo, prefixed, quote } from "./answer";
import { toText } from "./richtext";

const at = (email: string) => ({ name: null, email });
const [me, sam, joe, ann] = [at("jane@example.com"), at("sam@example.org"), at("joe@example.org"), at("ann@example.org")];
const known = { to: [{ name: "Jane", email: "Jane@Example.com" }, joe], cc: [ann, sam], bcc: [], replyTo: [] };

describe("whom an answer goes to", () => {
  it("is the sender, or where they want answers", () => {
    expect(answerTo({ from: [sam], to: [me] }, known, me.email, false)).toEqual({ to: [sam], cc: [] });
    expect(answerTo({ from: [sam], to: [me] }, { ...known, replyTo: [ann] }, me.email, false).to).toEqual([ann]);
  });

  it("is everyone but the user, each once, when answering all", () => {
    expect(answerTo({ from: [sam], to: [] }, known, me.email, true)).toEqual({ to: [sam, joe], cc: [ann] });
  });

  it("is whom the user's own message was for", () => {
    expect(answerTo({ from: [me], to: [joe] }, null, me.email, false).to).toEqual([joe]);
    expect(answerTo({ from: [me], to: [me] }, null, me.email, false).to).toEqual([me]);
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
