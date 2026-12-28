import type { Recipient } from "@dockpost/sdk";

/** What stands between the separators; one inside quotes belongs to a name, as in `"Doe, Jane"`. */
const parts = (input: string) => input.match(/(?:"[^"\n]*"|[^,;\n])+/g) ?? [];

/** The address being typed at the end of the field, and whether it is one already. */
export function typed(input: string): { words: string; whole: boolean } {
  const words = /[,;\n]\s*$/.test(input) ? "" : (parts(input).at(-1) ?? "").trim();
  return { words, whole: parseRecipients(words).recipients.length > 0 };
}

/** What replaces the address being typed, from the position `from` on, to make it `person`. */
export function complete(input: string, person: Recipient): { from: number; text: string } {
  const { words } = typed(input);
  return { from: input.length - input.slice(input.lastIndexOf(words)).length, text: `${formatRecipients([person])}, ` };
}

/** Recipients from what the user typed: `jane@example.com, Joe <joe@example.com>`. */
export function parseRecipients(input: string): { recipients: Recipient[]; invalid: string[] } {
  const recipients: Recipient[] = [];
  const invalid: string[] = [];
  for (const part of parts(input).map((p) => p.trim()).filter(Boolean)) {
    const named = /^(.*?)\s*<([^<>\s]+)>$/.exec(part);
    const email = named ? named[2]! : part;
    const name = named?.[1]?.replace(/^"|"$/g, "").trim() || null;
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) recipients.push({ name, email });
    else invalid.push(part);
  }
  return { recipients, invalid };
}

export const formatRecipients = (list: Recipient[] = []) =>
  list.map((r) => (r.name ? `${quoted(r.name)} <${r.email}>` : r.email)).join(", ");

/** A name with a separator needs quotes, or it reads as two addresses. */
const quoted = (name: string) => (/[,;<>"]/.test(name) ? `"${name.replaceAll('"', "'")}"` : name);

/** Up to two letters for a sender's avatar: from the name's words, else the address. */
export function initials(sender: { name: string | null; email: string } | undefined): string {
  const words = (sender?.name ?? "").match(/\p{L}[\p{L}\p{N}]*/gu) ?? [];
  const letters = words.length > 1 ? words[0]![0]! + words.at(-1)![0]! : (words[0] ?? sender?.email ?? "?")[0]!;
  return letters.toUpperCase();
}

/** A hue that stays the same for an address, so a sender keeps their colour. */
export function hue(email: string): number {
  let hash = 0;
  for (const char of email.toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}
