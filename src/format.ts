import type { Email, Invitation, OutgoingMessage, Recipient } from "@dockpost/sdk";

import { lang, t } from "./i18n.svelte";

export const sender = (email: { from: Recipient[] }) => email.from[0]?.name || email.from[0]?.email || t("noSender");

/** The address behind a sender's name, which anyone can choose; empty if the name is missing. */
export const senderAddress = (email: { from: Recipient[] }) => (email.from[0]?.name ? email.from[0].email : "");

export const when = (iso: string) => new Date(iso).toLocaleString(lang.current, { dateStyle: "short", timeStyle: "short" });

/** A message's time in the list; `today` is when this day began. */
export function inList(iso: string, today: number): string {
  const at = new Date(iso);
  const days = Math.round((new Date(iso).setHours(0, 0, 0, 0) - today) / 86_400_000) || 0;
  if (Math.abs(days) > 1) return when(iso);
  const name = new Intl.RelativeTimeFormat(lang.current, { numeric: "auto" }).format(days, "day");
  return `${name.charAt(0).toLocaleUpperCase(lang.current)}${name.slice(1)} ${time(at)}`;
}

export const time = (at: Date) => at.toLocaleTimeString(lang.current, { timeStyle: "short" });

/** When a meeting is, in the reader's time zone. */
export function meetingTime({ allDay, start, end }: Pick<Invitation, "allDay" | "start" | "end">): string {
  const day = { weekday: "short", day: "numeric", month: "long", year: "numeric" } as const;
  if (!allDay) return new Intl.DateTimeFormat(lang.current, { ...day, hour: "numeric", minute: "2-digit" }).formatRange(new Date(start), new Date(end));
  // Its end is the day after the last one.
  const last = new Date(`${end}T00:00`);
  last.setDate(last.getDate() - 1);
  const first = new Date(`${start}T00:00`);
  return new Intl.DateTimeFormat(lang.current, day).formatRange(first, last < first ? first : last);
}

/** How a meeting repeats, such as `Every 2 weeks · until June 1, 2027`. */
export function repeats({ frequency, interval, count, until }: NonNullable<Invitation["recurrence"]>): string {
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[frequency];
  const span = new Intl.NumberFormat(lang.current, { style: "unit", unit, unitDisplay: "long" }).format(interval);
  const often = interval > 1 ? t("invitation.every", { time: span }) : t(`invitation.${frequency}`);
  const date = until && new Date(`${until}T00:00`).toLocaleDateString(lang.current, { dateStyle: "long" });
  return [often, count && `${count}×`, date && t("invitation.until", { date })].filter(Boolean).join(" · ");
}

export const names = (people: Recipient[]) => people.map((p) => p.name || p.email).join(", ");

/** What a message window is opened with: the reference, and what its header shows at once. */
export interface MessageWindow {
  account: string;
  email: string;
  subject: string;
  from: Recipient[];
  /** Missing in what another Dockpost add-on or an older version opened. */
  to?: Recipient[];
  receivedAt: string;
  /** What the list knows, for what the main window does with it; without `to`, as a window takes 16 KiB only. */
  whole?: Email;
}

/** What a message window asks the main window to do with its message as it closes. */
export interface Asked {
  kind: "asked";
  what: "reply" | "all" | "forward" | "delete";
  account: string;
  email: Email;
}

export function isAsked(data: unknown): data is Asked {
  const d = data as Asked | null;
  return d?.kind === "asked" && typeof d.account === "string" && typeof d.email?.id === "string";
}

/** What a compose window holds, and hands back when it docks again. */
export interface ComposeWindow {
  kind: "compose";
  account: string;
  draft?: string;
  message: OutgoingMessage;
  /** The time it was planned to go out at, until the user plans it again. */
  sendAt?: string;
}

export function isComposeWindow(data: unknown): data is ComposeWindow {
  const d = data as ComposeWindow | null;
  return d?.kind === "compose" && typeof d.account === "string" && typeof d.message === "object" && d.message !== null;
}

export function isMessageWindow(data: unknown): data is MessageWindow {
  const d = data as MessageWindow | null;
  return (
    typeof d?.account === "string" &&
    typeof d.email === "string" &&
    typeof d.subject === "string" &&
    Array.isArray(d.from) &&
    typeof d.receivedAt === "string"
  );
}

/** A file size for people, such as `12 KB` or `1.5 MB`. */
export function fileSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${bytes.toLocaleString(lang.current, { maximumFractionDigits: unit > 1 ? 1 : 0 })} ${units[unit]}`;
}
