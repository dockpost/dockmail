import type { Email } from "@dockpost/sdk";

/** A message as the list holds it. IDs repeat across accounts, so `id` and `thread` have the account in them. */
export interface Mail extends Email {
  account: string;
}

/** A folder, or `ALL`. */
export interface Place {
  account: string;
  mailbox: string;
}

/** The inboxes of all accounts, as a folder that exists only in this view. */
export const ALL: Place = { account: "", mailbox: "*inboxes*" };

export const owned = (account: string, email: Email): Mail => ({ ...email, account, id: `${account}/${email.id}`, thread: `${account}/${email.thread}` });

/** The ID the account knows a message by. */
export const idOf = (mail: Mail) => mail.id.slice(mail.account.length + 1);

/** The message as everyone else knows it. */
export function plain(mail: Mail): Email {
  const { account, ...email } = mail;
  return { ...email, id: idOf(mail), thread: mail.thread.slice(account.length + 1) };
}

export function byAccount(mails: readonly Mail[]): Map<string, Mail[]> {
  const found = new Map<string, Mail[]>();
  for (const mail of mails) found.set(mail.account, [...(found.get(mail.account) ?? []), mail]);
  return found;
}

/**
 * The first `wanted` rows of several lists, each of which is in order already: of the next row
 * of each, the newest comes first. `same` says which messages share a row.
 */
export function join(lists: readonly (readonly Mail[])[], wanted: number, same: (mail: Mail) => string, isHere: (mail: Mail) => boolean): { emails: Mail[]; more: boolean } {
  const rows = lists.map((list) => {
    const found = new Map<string, Mail[]>();
    for (const mail of list) found.set(same(mail), [...(found.get(same(mail)) ?? []), mail]);
    return [...found.values()];
  });
  const at = (row: Mail[]) => Math.max(...row.filter(isHere).map((e) => Date.parse(e.snoozedUntil ?? e.receivedAt)));
  const emails: Mail[] = [];
  for (let taken = 0; taken < wanted; taken++) {
    let next: Mail[][] | undefined;
    for (const list of rows) if (list[0] && (!next || at(list[0]) > at(next[0]!))) next = list;
    if (!next) return { emails, more: false };
    emails.push(...next.shift()!);
  }
  return { emails, more: rows.some((list) => list.length > 0) };
}
