import type { Mail } from "./joined";

/** A row of the list: a conversation, or a message on its own. */
export interface Row {
  key: string;
  /** Its newest message in the open folder: the one the row shows and opens. */
  lead: Mail;
  /** All its messages, newest first, other folders' included. */
  all: Mail[];
  /** Those in the open folder, which is what an action on the conversation applies to. */
  here: Mail[];
}

/** What can be chosen in the list: a row as a whole, or one message of an open conversation. */
export interface Entry {
  key: string;
  email: Mail;
  /** Set for a conversation as a whole. */
  whole: boolean;
  /** The messages it stands for. */
  emails: Mail[];
}

export const keyOf = (email: Mail, whole: boolean) => (whole ? `c-${email.thread}` : `m-${email.id}`);

/** The rows for messages that come with their conversations together, newest first. */
export function rowsOf(emails: readonly Mail[], isHere: (email: Mail) => boolean, grouped: boolean): Row[] {
  if (!grouped) return emails.map((email) => ({ key: keyOf(email, false), lead: email, all: [email], here: [email] }));
  const threads = new Map<string, Mail[]>();
  for (const email of emails) threads.set(email.thread, [...(threads.get(email.thread) ?? []), email]);
  return [...threads.values()].flatMap((all) => {
    const here = all.filter(isHere);
    return here[0] ? [{ key: keyOf(here[0], true), lead: here[0], all, here }] : [];
  });
}

/** What the arrows step through, from top to bottom. */
export function entriesOf(rows: readonly Row[], expanded: readonly string[]): Entry[] {
  return rows.flatMap(({ key, lead, all, here }) => {
    if (all.length === 1) return [{ key: keyOf(lead, false), email: lead, whole: false, emails: here }];
    const children = expanded.includes(key) ? all.map((email) => ({ key: keyOf(email, false), email, whole: false, emails: [email] })) : [];
    return [{ key, email: lead, whole: true, emails: here }, ...children];
  });
}

/** Who wrote in a conversation, in the order they joined it, several by first name; `me` stands for the user. */
export function writers(all: readonly Mail[], mine: readonly string[], me: string): string {
  const people = new Map<string, string>();
  for (const { from } of [...all].reverse()) {
    const person = from[0];
    if (!person) continue;
    const key = person.email.toLowerCase();
    if (!people.has(key)) people.set(key, mine.some((own) => own.toLowerCase() === key) ? me : person.name || person.email);
  }
  const names = [...people.values()];
  // "Example, Alex" has its first name elsewhere: it stays whole.
  return names.map((name) => (names.length > 1 && !name.includes(",") ? name.split(" ")[0] : name)).join(", ");
}

/** `emails` after `moved` went to the folder `target` names for each; without one, they are gone. */
export function afterMove(emails: readonly Mail[], moved: readonly Mail[], isHere: (email: Mail) => boolean, target: (email: Mail) => string | null): Mail[] {
  const ids = new Set(moved.map((e) => e.id));
  const next = emails.flatMap((e) => {
    if (!ids.has(e.id)) return [e];
    const to = target(e);
    return to === null ? [] : [{ ...e, mailboxes: [to] }];
  });
  // A conversation stays while one of its messages is in the open folder.
  const left = new Set(next.filter(isHere).map((e) => e.thread));
  return next.filter((e) => left.has(e.thread));
}
