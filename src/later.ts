import type { Dockpost, OutgoingMessage } from "@dockpost/sdk";

/** How long a sent message waits for an undo; the notice that offers it goes a little earlier. */
export const UNDO_MS = 8_000;

/** Whether a message held back until `sendAt` waits for a time the user chose, not just for an undo. */
export const isLater = (sendAt: string | null | undefined, now = Date.now()) => !!sendAt && Date.parse(sendAt) - now > UNDO_MS;

function at(day: Date, days: number, hour: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days, hour);
}

/** The times offered for sending later: this evening, tomorrow morning and Monday morning. */
export function suggestions(now = new Date()): { id: "evening" | "tomorrow" | "monday"; at: Date }[] {
  const untilMonday = (8 - now.getDay()) % 7 || 7;
  return [
    ...(now.getHours() < 17 ? [{ id: "evening" as const, at: at(now, 0, 18) }] : []),
    { id: "tomorrow" as const, at: at(now, 1, 8) },
    ...(untilMonday > 1 ? [{ id: "monday" as const, at: at(now, untilMonday, 8) }] : []),
  ];
}

/** A message on its way that can still be taken back. */
export interface Held {
  account: string;
  id: number;
  /** Set if the user chose the time. */
  sendAt?: string;
}

/** Turns a message held back into a draft again. Fails if it is out already. */
export async function takeBack(dockpost: Dockpost, { account, id }: Held): Promise<{ account: string; draft: string; message: OutgoingMessage }> {
  const { id: draft } = await dockpost.mail.editSend({ account, id });
  const found = (await dockpost.mail.drafts(account)).find((d) => d.id === draft);
  return { account, draft, message: found?.message ?? { to: [], subject: "", text: "" } };
}
