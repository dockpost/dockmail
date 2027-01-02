import type { Email, MessageContent, Recipient, Recipients } from "@dockpost/sdk";

import { escape, fromText } from "./richtext";

const same = (a: Recipient, b: { email: string }) => a.email.toLowerCase() === b.email.toLowerCase();
const among = (a: Recipient, addresses: readonly string[]) => addresses.some((email) => same(a, { email }));

/** Whom an answer goes to; `me` are the user's addresses. One to the user's own message goes on to the people it was for. */
export function answerTo(
  email: Pick<Email, "from" | "to">,
  known: Recipients | null,
  me: readonly string[],
  all: boolean,
): { to: Recipient[]; cc: Recipient[] } {
  const own = email.from.some((a) => among(a, me));
  const original = known?.to ?? email.to;
  const sender = known?.replyTo.length ? known.replyTo : email.from;
  const taken: Recipient[] = [];
  const take = (list: Recipient[]) =>
    list.filter((a) => {
      if (among(a, me) || taken.some((other) => same(a, other))) return false;
      taken.push(a);
      return true;
    });
  const to = take(own ? original : all ? [...sender, ...original] : sender);
  // A note to oneself still needs somewhere to go.
  return { to: to.length ? to : email.from, cc: all ? take(known?.cc ?? []) : [] };
}

/** The one of the user's addresses a message was sent to, or from if it is the user's own; the answer goes out from it. */
export function answerFrom(email: Pick<Email, "from" | "to">, known: Recipients | null, me: readonly string[]): string | undefined {
  const addressed = [...email.from, ...(known ? [...known.to, ...known.cc, ...known.bcc] : email.to)].find((a) => among(a, me));
  return addressed && me.find((email) => same(addressed, { email }));
}

/** `subject` with `prefix` in front, unless one of `known`, such as another language's, already is. */
export const prefixed = (subject: string, prefix: string, known: RegExp) => (known.test(subject) ? subject : `${prefix} ${subject}`);

/** The original below an empty line to write on: `intro`, a line each, then what it said. */
export function quote(intro: string[], content: MessageContent | null): string {
  if (!content) return "";
  const said = content.html ?? fromText(content.text ?? "").replace(/ {2}/g, "&nbsp; ");
  return `<div><br></div><div><br></div>${intro.map((line) => `<div>${escape(line)}</div>`).join("")}<blockquote>${said}</blockquote>`;
}
