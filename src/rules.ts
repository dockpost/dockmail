import type { Mailbox, Rule } from "@dockpost/sdk";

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
