import type { Dockpost, EmailRef, Recipient, Recipients, RenderedMessage } from "@dockpost/sdk";

import { formatRecipients } from "./addresses";
import { lang, t } from "./i18n.svelte";

export interface Printed {
  subject: string;
  from: Recipient[];
  to?: Recipient[];
  receivedAt: string;
}

/** Prints a message as it shows: with its remote images if they are loaded. */
export function printMessage(dockpost: Dockpost, ref: EmailRef, email: Printed, known: Recipients | null, shown: RenderedMessage | null): Promise<void> {
  const when = new Date(email.receivedAt).toLocaleString(lang.current, { dateStyle: "full", timeStyle: "short" });
  const to = known?.to ?? email.to ?? [];
  const lines = [
    t("forward.from", { from: formatRecipients(email.from) }),
    ...(to.length ? [t("forward.to", { to: formatRecipients(to) })] : []),
    ...(known?.cc.length ? [t("forward.cc", { cc: formatRecipients(known.cc) })] : []),
    t("forward.date", { when }),
  ];
  return dockpost.mail.print({ ...ref, title: email.subject || t("noSubject"), lines, loadRemote: shown?.remoteAllowed ?? false });
}
