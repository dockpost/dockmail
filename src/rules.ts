import type { Dockpost, Email, Mailbox, Rule } from "@dockpost/sdk";

import { t } from "./i18n.svelte";

export const EMPTY: Rule = { enabled: true, from: [], to: [], subject: [], moveTo: null, markSeen: false };

/** The texts in a field, which the user separates with semicolons: a subject may well have commas. */
export const texts = (field: string): string[] => [...new Set(field.split(";").map((text) => text.trim()))].filter(Boolean);

/** What a rule looks for, in words. */
export const looksFor = (rule: Rule): string =>
  (["from", "to", "subject"] as const)
    .filter((part) => rule[part].length)
    .map((part) => t(`rules.if.${part}`, { texts: rule[part].map((text) => t("rules.quoted", { text })).join(` ${t("rules.or")} `) }))
    .join(` ${t("rules.and")} `);

/** What a rule does, in words. */
export const does = (rule: Rule, folders: Mailbox[]): string =>
  [
    ...(rule.moveTo ? [t("rules.moves", { name: folders.find((f) => f.id === rule.moveTo)?.name ?? t("rules.folderGone") })] : []),
    ...(rule.markSeen ? [t("rules.marksRead")] : []),
  ].join(", ");

const holds = (texts: string[], ...within: (string | null)[]) =>
  !texts.length || texts.some((text) => within.some((w) => w?.toLowerCase().includes(text.toLowerCase())));

/** Whether a rule means this message, as the server would find when it arrives. */
// ponytail: the list does not know Cc, so a rule for "To or Cc" misses who is only in Cc.
export const fits = (rule: Rule, email: Pick<Email, "from" | "to" | "subject">): boolean =>
  holds(rule.from, ...email.from.flatMap((p) => [p.name, p.email])) &&
  holds(rule.to, ...email.to.flatMap((p) => [p.name, p.email])) &&
  holds(rule.subject, email.subject);

const PAGE = 500;

/** Does to the messages in the inbox what the rule does to new ones, and tells to how many. */
export async function applyTo(dockpost: Dockpost, account: string, inbox: string, rule: Rule): Promise<number> {
  const emails: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await dockpost.mail.emails({ account, mailbox: inbox, offset, limit: PAGE });
    emails.push(...page.filter((email) => fits(rule, email)).map((e) => e.id));
    if (page.length < PAGE) break;
  }
  if (!emails.length) return 0;
  if (rule.markSeen) await dockpost.mail.mark({ account, emails, seen: true });
  if (rule.moveTo) await dockpost.mail.move({ account, emails, from: inbox, to: rule.moveTo });
  return emails.length;
}
