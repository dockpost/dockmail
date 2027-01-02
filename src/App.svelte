<script lang="ts">
  import { Button, Toast } from "@dockpost/components";
  import {
    type Account,
    type Action,
    type Address,
    type Command,
    type Draft,
    type Email,
    type EmailRef,
    type Mailbox,
    type OutgoingMessage,
    type QueuedMessage,
    type Recipients,
    type RenderedMessage,
    type Dockpost,
    DockpostError,
  } from "@dockpost/sdk";
  import { onMount, tick, untrack } from "svelte";
  import { slide } from "svelte/transition";

  import Addressees from "./Addressees.svelte";
  import { formatRecipients, hue, initials } from "./addresses";
  import { answerFrom, answerTo, prefixed, quote } from "./answer";
  import Attachments from "./Attachments.svelte";
  import Compose, { type Forwarded, type Late } from "./Compose.svelte";
  import { afterMove, type Entry, entriesOf, keyOf, rowsOf, writers } from "./conversations";
  import Folders from "./Folders.svelte";
  import { arrange, NO_SETTINGS, STANDARD, withNames } from "./folders";
  import { type Asked, type ComposeWindow, inList, isAsked, isComposeWindow, type MessageWindow, names, sender, senderAddress, time, when } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";
  import { ALL, byAccount, idOf, join, type Mail, owned, type Place, plain } from "./joined";
  import { findDraft, type Held, isLater, suggestions, takeBack } from "./later";
  import InvitationCard from "./InvitationCard.svelte";
  import Part from "./Part.svelte";
  import { printMessage } from "./print";
  import Menu, { type MenuItem } from "./Menu.svelte";
  import Placeholder from "./Placeholder.svelte";
  import Rules from "./Rules.svelte";
  import SourceDialog from "./SourceDialog.svelte";
  import SnoozeDialog from "./SnoozeDialog.svelte";
  import { theme } from "./theme.svelte";
  import Unsubscribe from "./Unsubscribe.svelte";

  let { dockpost }: { dockpost: Dockpost } = $props();

  /** Rows the list grows by, and the most one call returns. */
  const PAGE = 100;
  const MAX_PAGE = 500;

  let accounts: Account[] = $state([]);
  /** Each account's folders as the server names them. */
  let loaded: Record<string, Mailbox[]> = $state({});
  const folders = $derived(
    Object.fromEntries(Object.entries(loaded).map(([id, list]) => [id, withNames(list, Object.fromEntries(STANDARD.map((role) => [role, t(`folders.${role}`)])))])),
  );
  let open: Place | null = $state(null);
  let emails: Mail[] = $state([]);
  /** How many rows of the open folder the list asks for; its end asks for more. */
  let shown = PAGE;
  /** The open folder's messages are on their way and none are known yet. */
  let loading = $state(false);
  /** What each folder showed when the user left it, until Mail closes. */
  const left = new Map<string, { emails: Mail[]; hasMore: boolean; drafts: Draft[]; outbox: Queued[] }>();
  let listElement: HTMLElement | undefined = $state();
  /** The folder has more rows than the list holds. */
  let hasMore = $state(false);
  let reading: Mail | null = $state(null);
  let message: RenderedMessage | null = $state(null);
  /** The user asked for the open message's remote images this once. */
  let loadRemote = false;
  /** The open message's text is on its way. */
  let fetching = $state(false);
  /** Whom the open message went to; null until the server said so, or if it cannot. */
  let recipients: Recipients | null = $state(null);
  let error: string | null = $state(null);
  let loadError: string | null = $state(null);
  let focus = $state(false);
  let drafts: Draft[] = $state([]);
  /** Drafts the user discarded, which go once that can no longer be undone. */
  let discarding: string[] = $state([]);
  /** A message on its way, and the account it goes out from. */
  type Queued = QueuedMessage & { account: string };
  let outbox: Queued[] = $state([]);
  let offered: Action[] = $state([]);
  /** The message being written; `resumes` is the server's draft it was until just now. */
  let composing: { account: string; draft?: string; message: OutgoingMessage; forwarding?: Forwarded; late?: Late; sendAt?: string; unsigned?: boolean; resumes?: string } | null =
    $state(null);
  /** The original for an answer is on its way, and takes a moment. */
  let preparing = $state(false);
  /** A draft from the server is being opened. */
  let resuming = false;
  let composer: Compose | undefined = $state();
  let toast: { text: string; undo?: () => Promise<void> } | null = $state(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  /** Takes back the last change, also once its notice is gone. */
  let undoable: (() => Promise<void>) | undefined;
  /** The accounts a sync the user asked for still waits on. */
  let syncing: string[] = $state([]);

  /** With `aim`, the menu is for these messages instead of the open or picked ones. */
  let menu: { kind: "more" | "move" | "view" | "snooze"; x: number; y: number; aim?: Aim } | null = $state(null);
  /** What a menu was asked for with a right click; `key` names its entry in the list. */
  interface Aim {
    key?: string;
    /** The message it is about; null for picked ones. */
    email: Mail | null;
    emails: Mail[];
  }
  /** The message whose source shows. */
  let sourceOf: EmailRef | null = $state(null);
  /** The messages the user is choosing a time for. */
  let snoozing: Mail[] | null = $state(null);
  /** The messages whose removal for good the user is asked about. */
  let removing: Mail[] | null = $state(null);
  /** The account whose rules for incoming mail are open; with `from`, a new one for that sender. */
  let ruling: { account: Account; from?: string } | null = $state(null);
  /** The messages being dragged onto a folder. */
  let dragged: Mail[] | null = $state(null);
  /** The messages picked in the list, by id; actions then apply to them, not to the open one. */
  let picked: string[] = $state([]);
  /** The list entries between which a pick with Shift goes, by key. */
  let anchor: string | null = null;
  let reach: string | null = null;

  /** Whether the user wants conversations in the list; drafts are always on their own. */
  let grouping = $state(true);
  /** Set while the open folder's list shows only such messages. */
  let filter: "unread" | "flagged" | null = $state(null);
  /** The start of this day, for the times in the list. */
  let today = $state(new Date().setHours(0, 0, 0, 0));
  /** The conversations open in the list, by key. */
  let expanded: string[] = $state([]);
  /** Whether the conversation of the open message is chosen, not just that message. */
  let whole = $state(false);
  /** The messages that show below or above the open one in its conversation, not just as a line. */
  let unfolded: string[] = $state([]);
  /** The open message came up by itself after another one left, and counts as unread for now. */
  let unnoticed = false;
  /** In a narrow view, the folders lie over the list while this is set. */
  let foldersOpen = $state(true);

  const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The Inbox's unread messages, as a number on the Mail icon and the app's.
  const unread = $derived(
    Object.values(folders)
      .flat()
      .filter((f) => f.role === "inbox")
      .reduce((sum, f) => sum + f.unread, 0),
  );
  $effect(() => {
    dockpost.shell.badge(unread).catch(() => {});
  });

  // A toast sits where the compose form has its Send button: a message being written closes it.
  $effect(() => {
    if (!composing) return;
    toast = null;
    foldersOpen = false;
  });

  /** Moves the message being written into a window of its own. */
  const detach = {
    get label() {
      return t("compose.window");
    },
    to: async (state: ComposeWindow) => {
      await dockpost.shell.openWindow(state.message.subject || t("compose"), state);
      composing = null;
    },
  };

  async function load() {
    const folder = open;
    try {
      // The open folder is asked for first: that is what the user waits for.
      await Promise.all([folder && loadList(folder).catch(unlessRemoved), loadFolders()]);
      loadError = null;
    } catch (e) {
      // Another folder is open by now, such as when this one's account was removed.
      if (open?.account !== folder?.account || open?.mailbox !== folder?.mailbox) return;
      loadError = errorMessage(e);
      loading = false;
    }
  }

  const inboxes = $derived(
    accounts.flatMap((a): Place[] => {
      const inbox = folders[a.id]?.find((f) => f.role === "inbox");
      return inbox ? [{ account: a.id, mailbox: inbox.id }] : [];
    }),
  );
  const isAll = (folder: Place | null) => folder?.account === ALL.account;
  /** The folders whose messages a folder shows: itself, or every inbox. */
  const sources = (folder: Place) => (isAll(folder) ? inboxes : [folder]);
  /** The open folder in the account of a message. */
  const homeOf = (account: string) => (open ? sources(open).find((f) => f.account === account)?.mailbox : undefined);
  const isHere = (email: Mail) => email.mailboxes.includes(homeOf(email.account) ?? "");
  /** Mail was last left with all inboxes open, and starts there. */
  let startsWithAll = false;

  /** An account that is gone is no error: `loadFolders` leaves its folder. */
  function unlessRemoved(e: unknown) {
    if (!(e instanceof DockpostError && e.code === "unknown-account")) throw e;
  }

  async function loadFolders() {
    accounts = await dockpost.mail.accounts();
    for (const account of accounts) {
      await refreshCounts(account.id);
    }
    const known = (id: string) => accounts.some((a) => a.id === id);
    for (const id of Object.keys(loaded)) if (!known(id)) delete loaded[id];
    if (!open || (isAll(open) ? inboxes.length < 2 : !known(open.account))) leave();
  }

  /** The first `wanted` rows of a folder, and whether it has more. */
  // ponytail: fetches all rows again for each page more; pages of their own once lists of many thousands feel slow.
  async function fetchFolder(folder: Place, wanted: number) {
    const conversations = grouping && roleOf(folder) !== "drafts";
    const found = new Map<string, Mail>();
    let more = true;
    for (let offset = 0; more && offset < wanted; offset += MAX_PAGE) {
      const limit = Math.min(MAX_PAGE, wanted - offset);
      const page = await dockpost.mail.emails({ ...folder, offset, limit, conversations });
      // Mail that arrives in between moves rows to the next page: each still counts once.
      for (const email of page) found.set(email.id, owned(folder.account, email));
      more = (conversations ? new Set(page.map((e) => e.thread)).size : page.length) === limit;
    }
    return { emails: [...found.values()], more };
  }

  async function fetchList(folder: Place, wanted: number) {
    if (!isAll(folder)) return fetchFolder(folder, wanted);
    const lists = await Promise.all(inboxes.map((inbox) => fetchFolder(inbox, wanted).catch((e) => (unlessRemoved(e), { emails: [], more: false }))));
    const all = join(lists.map((l) => l.emails), wanted, (e) => (grouping ? e.thread : e.id), (e) => inboxes.some((i) => i.account === e.account && e.mailboxes.includes(i.mailbox)));
    return { emails: all.emails, more: all.more || lists.some((l) => l.more) };
  }

  async function fetchOutbox(folder: Place): Promise<Queued[]> {
    const queues = await Promise.all(sources(folder).map(async ({ account }) => (await dockpost.mail.outbox(account)).map((q) => ({ ...q, account }))));
    return queues.flat();
  }

  /** Counts what the user changes, when it shows and when the device knows it. */
  let changes = 0;

  /** For every change that shows at once: a list read before it is out of date. */
  async function change<T>(told: Promise<T>): Promise<T> {
    changes++;
    try {
      return await told;
    } finally {
      changes++;
    }
  }

  /** Fills the list anew, or leaves it if another folder opened meanwhile. */
  async function loadList(folder: Place) {
    // ponytail: a filter reads the whole folder from the device; one in the core once that feels slow.
    const rowsWanted = () => (filter ? Infinity : shown);
    const wanted = rowsWanted();
    const before = changes;
    const [list, saved, waiting] = await Promise.all([
      fetchList(folder, wanted),
      isAll(folder) ? [] : dockpost.mail.drafts(folder.account),
      fetchOutbox(folder),
    ]);
    if (open?.account !== folder.account || open.mailbox !== folder.mailbox || rowsWanted() !== wanted) return;
    if (changes !== before) return loadList(folder);
    [emails, hasMore, drafts, outbox] = [list.emails, list.more, saved, waiting];
    loading = false;
  }

  async function showMore() {
    if (!hasMore) return;
    hasMore = false;
    shown += PAGE;
    await load();
  }

  /** Asks for more rows once the list's end comes near. */
  function nearEnd(end: HTMLElement) {
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && void showMore(), {
      root: end.closest(".list"),
      rootMargin: "0px 0px 800px 0px",
    });
    observer.observe(end);
    return { destroy: () => observer.disconnect() };
  }

  /** No folder is open, as at the start, or its account was removed: an inbox opens, if there is one. */
  function leave() {
    const next = startsWithAll && inboxes.length > 1 ? ALL : inboxes[0];
    if (next) return void openFolder(next.account, next.mailbox);
    open = reading = message = null;
    [emails, drafts, outbox, picked] = [[], [], [], []];
    hasMore = loading = false;
  }

  const keyOfFolder = (folder: Place | null) => JSON.stringify([folder?.account, folder?.mailbox]);

  /** Shows a folder at once, with the messages it had when last left, and then loads it anew. */
  async function openFolder(account: string, mailbox: string) {
    // One page is kept, so that coming back does not have to draw all that was scrolled to.
    const page = allRows.slice(0, PAGE).flatMap((r) => r.all);
    if (open && !loading) left.set(keyOfFolder(open), { emails: page, hasMore: hasMore || allRows.length > PAGE, drafts, outbox });
    filter = null;
    const kept = left.get(keyOfFolder({ account, mailbox }));
    if (open?.account !== account) [drafts, outbox] = [kept?.drafts ?? [], kept?.outbox ?? []];
    [emails, hasMore, loading] = [kept?.emails ?? [], kept?.hasMore ?? false, !kept];
    shown = PAGE;
    open = { account, mailbox };
    if (startsWithAll !== isAll(open)) dockpost.storage.set("allInboxes", (startsWithAll = isAll(open))).catch((e) => (error = errorMessage(e)));
    foldersOpen = false;
    reading = null;
    picked = [];
    expanded = [];
    message = null;
    recipients = null;
    await tick();
    listElement?.scrollTo(0, 0);
    await load();
  }

  const refOf = (email: Mail): EmailRef => ({ account: email.account, email: idOf(email) });

  /** Opens a message; `all` chooses its conversation with it. `byItself` leaves it unread. */
  async function read(email: Mail | null, all = false, byItself = false) {
    if (email && isDraft(email)) return resume(email);
    // Another message closes the one being written; it is kept as a draft first.
    if (email && composing && !(await composer?.close())) return;
    await show(email, all, byItself);
  }

  /** Marks what the reading pane shows as read. */
  function markShown() {
    unnoticed = false;
    if (!reading) return;
    for (const email of [reading, ...others.filter((e) => unfolded.includes(e.id))]) {
      if (!email.flags.seen) setFlags(email, { seen: true }).catch((e) => (error = errorMessage(e)));
    }
  }

  /** The user turned to a message that had opened by itself. */
  const notice = () => unnoticed && markShown();

  /** A click into a message's page reaches this view only as its loss of the focus. */
  const onblur = () => document.activeElement?.closest("article iframe") && notice();

  /** Shows one more message of the open conversation, or makes it a line again. */
  async function unfold(email: Mail) {
    if (isDraft(email)) return void read(email);
    if (unfolded.includes(email.id)) {
      unfolded = unfolded.filter((id) => id !== email.id);
      return;
    }
    unfolded = [...unfolded, email.id];
    markShown();
    await tick();
    document.getElementById(`part-${email.id}`)?.scrollIntoView({ block: "nearest" });
  }

  /** A draft on the server, which another device may have written. */
  const isDraft = (email: Mail) => email.mailboxes.includes(folderOf("drafts", email.account)?.id ?? "");

  /** Goes on writing a draft from the server; if that fails, the user can at least read it. */
  async function resume(email: Mail) {
    const ref = refOf(email);
    // A double click brings the second one while the first is at it.
    if (resuming || composing?.resumes === email.id) return;
    resuming = true;
    try {
      if (composing && !(await composer?.close())) return;
      const { id } = await dockpost.mail.editDraft(ref);
      composing = { ...(await findDraft(dockpost, ref.account, id)), resumes: email.id };
      await load();
    } catch (e) {
      error = errorMessage(e);
      await show(email);
    } finally {
      resuming = false;
    }
  }

  /** Goes on writing a draft on this device. */
  async function write(draft: string) {
    if (!open || composing?.draft === draft) return;
    const { account } = open;
    try {
      // Closing may just have saved this one, so its text is read after that.
      if (composing && !(await composer?.close())) return;
      composing = await findDraft(dockpost, account, draft);
    } catch (e) {
      error = errorMessage(e);
    }
  }

  async function show(email: Mail | null, all = false, byItself = false) {
    reading = email;
    whole = all;
    picked = [];
    anchor = reach = email && keyOf(email, all);
    message = null;
    loadRemote = false;
    recipients = null;
    const ref = email && refOf(email);
    fetching = email !== null;
    if (!email || !ref) return;
    const row = rows.find((r) => r.all.some((e) => e.id === email.id));
    // ponytail: the newest five unread ones, as each is a page of its own; the rest are lines in bold.
    unfolded = all && row ? row.all.filter((e) => e.id !== email.id && !e.flags.seen && !isDraft(e)).slice(0, 5).map((e) => e.id) : [];
    unnoticed = byItself;
    if (!byItself) markShown();
    if (!all && row && row.all.length > 1 && !expanded.includes(row.key)) {
      expanded = [...expanded, row.key];
      await tick();
    }
    const entry = document.getElementById(anchor!);
    entry?.scrollIntoView({ block: "nearest" });
    // In the list the frame goes along, as keys act on what has it.
    const active = document.activeElement;
    if (!active || active === document.body || active.closest("[data-entry]")) focusEntry(anchor!);
    // Without an answer, such as offline, the header shows what the list knows.
    dockpost.mail
      .recipients(ref)
      .then((known) => reading?.id === email.id && (recipients = known))
      .catch(() => {});
    try {
      const rendered = await dockpost.mail.message(ref, { dark: theme.dark });
      if (reading?.id !== email.id) return;
      message = rendered;
      if (!rendered) error = t("message.gone");
      else loadAhead();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      if (reading?.id === email.id) fetching = false;
    }
  }

  const focusEntry = (key: string) => document.getElementById(key)?.querySelector<HTMLElement>("[data-entry]")?.focus({ preventScroll: true });

  /** The list entry the user sees framed, if any: keys act on it, whatever else is open. */
  function framed(): Entry | undefined {
    const active = document.activeElement;
    const key = active?.matches(":focus-visible") && active.closest("[data-entry]")?.getAttribute("data-entry");
    return key ? entries.find((e) => e.key === key) : undefined;
  }

  /** The one message that keys act on. */
  const oneMessage = () => (chosen.length ? null : (framed()?.email ?? reading));

  /** Has the device keep the text of the next message, so that it opens without waiting. That marks nothing as read and loads no images. */
  function loadAhead() {
    const next = entries[entries.findIndex((e) => e.key === current) + 1];
    const ref = next && !isDraft(next.email) && refOf(next.email);
    if (ref) dockpost.mail.content(ref).catch(() => {});
  }

  /** Draws the message being read anew: with its remote images this once, or in the theme's colours. */
  async function redraw() {
    const email = reading;
    const ref = email && refOf(email);
    if (!email || !ref) return;
    try {
      const rendered = await dockpost.mail.message(ref, { loadRemote, dark: theme.dark });
      if (reading?.id === email.id) message = rendered;
    } catch (e) {
      error = errorMessage(e);
    }
  }
  $effect(() => {
    void theme.dark;
    untrack(() => message && void redraw());
  });

  async function syncNow() {
    if (syncing.length) return;
    syncing = accounts.map((a) => a.id);
    try {
      await dockpost.mail.sync();
    } catch (e) {
      syncing = [];
      error = errorMessage(e);
    }
  }

  /** Opens the message in a window of its own. */
  function openWindow(email: Mail | null) {
    // A draft is open for writing after the first click.
    if (!email || isDraft(email)) return;
    const whole = plain($state.snapshot(email));
    const { subject, from, to, receivedAt } = whole;
    const data: MessageWindow = { ...refOf(email), subject, from, to, receivedAt, whole: { ...whole, to: [] } };
    dockpost.shell.openWindow(subject || t("noSubject"), data).catch((e) => (error = errorMessage(e)));
  }

  async function trustSender() {
    const ref = reading && refOf(reading);
    if (!ref) return;
    try {
      await dockpost.mail.allowRemoteContent(ref);
      notice();
      await read(reading, whole);
    } catch (e) {
      error = errorMessage(e);
    }
  }

  function step(by: 1 | -1) {
    const from = framed()?.key ?? current;
    const index = entries.findIndex((e) => e.key === from);
    const next = entries[index === -1 ? 0 : index + by];
    if (next) notice();
    if (next) void read(next.email, next.whole);
  }

  /** Opens or closes a conversation in the list. */
  function fold(key: string, open: boolean) {
    expanded = open ? [...new Set([...expanded, key])] : expanded.filter((k) => k !== key);
    // Closed, the row stands for its conversation: the open message must not hide in it.
    const row = rows.find((r) => r.key === key);
    if (!open && !whole && row?.all.some((e) => e.id === reading?.id)) void read(row.lead, true);
  }

  async function group(on: boolean) {
    grouping = on;
    left.clear();
    dockpost.storage.set("grouping", on).catch((e) => (error = errorMessage(e)));
    expanded = [];
    picked = [];
    await load();
    const row = rows.find((r) => r.all.some((e) => e.id === reading?.id));
    whole = on && row !== undefined && row.all.length > 1 && row.lead.id === reading?.id;
    if (reading) anchor = reach = keyOf(reading, whole);
  }

  /** Shows only such messages of the open folder, or all of them again. */
  async function showOnly(wanted: typeof filter) {
    filter = filter === wanted ? null : wanted;
    picked = [];
    shown = PAGE;
    loading = filter !== null && hasMore && rows.length === 0;
    await load();
  }

  async function setFlags(email: Mail, flags: { seen?: boolean; flagged?: boolean }) {
    const ref = refOf(email);
    if (!ref) return;
    const { seen, flagged } = email.flags;
    const show = (flags: { seen?: boolean; flagged?: boolean }) => {
      for (const e of [email, emails.find((e) => e.id === email.id), reading?.id === email.id ? reading : null]) {
        if (e) Object.assign(e.flags, flags);
      }
    };
    // Shown at once: the server may take its time.
    show(flags);
    try {
      await change(dockpost.mail.update({ ...ref, ...flags }));
    } catch (e) {
      show({ seen, flagged });
      throw e;
    }
    await refreshCounts(ref.account);
  }

  /** The folders being marked as read; once the device says no more than this, it has marked them all. */
  const clearing = new Map<string, number>();

  /** The folders' counts, which the core shifts with each local change. */
  async function refreshCounts(account: string): Promise<void> {
    const before = changes;
    const list = await dockpost.mail.mailboxes(account);
    if (changes !== before) return refreshCounts(account);
    for (const f of list) if (f.unread > (clearing.get(keyOfFolder({ account, mailbox: f.id })) ?? Infinity)) f.unread = 0;
    loaded[account] = list;
  }

  /** Tells each account about its own messages, and goes on with the others if one refuses. */
  async function tellEach(mails: Mail[], tell: (account: string, ids: string[], own: Mail[]) => Promise<unknown>) {
    const told = await Promise.allSettled([...byAccount(mails)].map(async ([account, own]) => {
      await change(tell(account, own.map(idOf), own));
      // Not before: the device may answer this first, with the counts from before.
      await refreshCounts(account);
    }));
    const refused = told.find((r) => r.status === "rejected");
    if (refused) throw refused.reason;
  }

  /** Sets a flag on many messages: shown at once, and the servers follow. */
  async function mark(mails: Mail[], flags: { seen?: boolean; flagged?: boolean }) {
    const [marked, counted] = [new Set(mails.map((e) => e.id)), new Set<string>()];
    for (const email of [...emails, ...(reading ? [reading] : []), ...[...left.values()].flatMap((folder) => folder.emails)]) {
      if (!marked.has(email.id)) continue;
      if (!counted.has(email.id) && flags.seen !== undefined && flags.seen !== email.flags.seen) {
        for (const f of loaded[email.account] ?? []) if (email.mailboxes.includes(f.id)) f.unread = Math.max(0, f.unread + (flags.seen ? -1 : 1));
      }
      counted.add(email.id);
      Object.assign(email.flags, flags);
    }
    try {
      await tellEach(mails, (account, ids) => dockpost.mail.mark({ account, emails: ids, ...flags }));
    } catch (e) {
      toast = null;
      error = errorMessage(e);
      // Those that were refused show as before.
      await load();
    }
  }

  /** Marks every unread message in a folder as read. */
  async function markFolderRead(account: string, mailbox: string) {
    const place = { account, mailbox };
    if (keyOfFolder(open) === keyOfFolder(place)) unnoticed = false;
    const name = isAll(place) ? t("folders.all") : (folders[account]?.find((f) => f.id === mailbox)?.name ?? "");
    const undos: (() => Promise<void>)[] = [];
    // One notice for all: each folder that is through adds to what it takes back.
    await Promise.all(
      sources(place).map((folder) =>
        clearFolder(folder, (undo) => {
          undos.push(undo);
          notify(t("toast.markedRead", { name }), async () => void (await Promise.all(undos.map((u) => u()))));
        }),
      ),
    );
  }

  async function clearFolder({ account, mailbox }: Place, done: (undo: () => Promise<void>) => void) {
    const folder = () => loaded[account]?.find((f) => f.id === mailbox);
    const show = (unread: number) => {
      const f = folder();
      if (f) f.unread = unread;
    };
    const before = folder()?.unread ?? 0;
    // What shows goes first: reading through a large folder takes a while.
    const shows = emails.filter((e) => e.account === account && !e.flags.seen && e.mailboxes.includes(mailbox));
    const unread = new Map(shows.map((e) => [e.id, e]));
    const key = keyOfFolder({ account, mailbox });
    clearing.set(key, -1);
    const first = shows.length ? mark(shows, { seen: true }) : undefined;
    show(0);
    try {
      for (let offset = 0; ; offset += MAX_PAGE) {
        const page = await dockpost.mail.emails({ account, mailbox, offset, limit: MAX_PAGE });
        for (const e of page.map((e) => owned(account, e))) if (!e.flags.seen && !unread.has(e.id)) unread.set(e.id, e);
        if (page.length < MAX_PAGE) break;
      }
    } catch (e) {
      error = errorMessage(e);
      clearing.delete(key);
      return refreshCounts(account);
    }
    const all = [...unread.values()];
    if (all.length) done(() => {
      clearing.delete(key);
      const told = mark(all, { seen: false });
      show(before);
      return told;
    });
    // New mail may come in meanwhile: that still counts.
    clearing.set(key, before - all.length / 2);
    const rest = all.slice(shows.length);
    const then = rest.length ? mark(rest, { seen: true }) : undefined;
    await Promise.all([first, then]);
    clearing.delete(key);
    await refreshCounts(account);
  }

  /** The picked messages in the list's order, or else the open conversation or message: what an action applies to. */
  const targets = (): Mail[] => {
    if (chosen.length) return chosen;
    const entry = framed();
    if (entry) return entry.emails;
    if (!reading) return [];
    return (whole && entries.find((e) => e.key === current)?.emails) || [reading];
  };

  /** Picks an entry's messages or lets go of them; with `range`, picks everything from the last pick to it. */
  async function pick(entry: Entry, range = false) {
    if (composing && !(await composer?.close())) return;
    const at = (key: string | null) => entries.findIndex((e) => e.key === key);
    const ids = entry.emails.map((e) => e.id);
    if (range && at(anchor) !== -1) {
      const [first, last] = [at(anchor), at(entry.key)].sort((a, b) => a - b);
      picked = [...new Set(entries.slice(first, last! + 1).flatMap((e) => e.emails.map((email) => email.id)))];
      reach = entry.key;
      return;
    }
    // What is open is part of what the user sees as selected.
    const before = picked.length || !reading || at(current) === -1 ? picked : targets().map((e) => e.id);
    picked = isPicked(entry) ? before.filter((id) => !ids.includes(id)) : [...new Set([...before, ...ids])];
    anchor = reach = entry.key;
  }

  const isPicked = (entry: Entry) => entry.emails.every((e) => picked.includes(e.id));

  /** Moves the other end of a range picked with Shift and the arrows. */
  function extend(by: 1 | -1) {
    const at = entries.findIndex((e) => e.key === reach);
    const next = at === -1 ? undefined : entries[at + by];
    if (!next) return;
    void pick(next, true);
    document.getElementById(next.key)?.scrollIntoView({ block: "nearest" });
  }

  function click(event: MouseEvent, entry: Entry) {
    const onAvatar = (event.target as Element).closest(".avatar") !== null;
    if (event.shiftKey) void pick(entry, true);
    else if (onAvatar || event.ctrlKey || event.metaKey) void pick(entry);
    else void read(entry.email, entry.whole);
  }

  async function toggle(flag: "seen" | "flagged", emails = targets()) {
    if (emails.some((e) => e.id === reading?.id)) unnoticed = false;
    const on = !emails.every((e) => e.flags[flag]);
    await mark(emails.filter((e) => e.flags[flag] !== on), { [flag]: on });
  }

  /** Says what was done; `brief` is for what can be taken back only while the notice shows. */
  function notify(text: string, undo?: () => Promise<void>, brief = false) {
    toast = { text, undo };
    if (undo) undoable = brief ? undefined : undo;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 6000);
  }

  const folderOf = (wanted: Mailbox["role"], account: string) => folders[account]?.find((f) => f.role === wanted);

  /** The folder in a message's own account, if it has such a one. */
  type Target = (account: string) => Mailbox | undefined;

  /**
   * Shows messages where they went, `target`, or takes them out of the list. If that leaves
   * the open one without its place, the next one opens.
   */
  function takeOut(gone: Mail[], target: Target = () => undefined) {
    if (!open) return;
    const [before, several] = [entries, chosen.length > 1];
    const index = before.findIndex((e) => e.key === current);
    // A conversation does not show what is in the trash or junk, unless that folder is open.
    const shownIn = ({ account }: Mail) => {
      const to = target(account);
      return !grouped || !to || (to.id !== homeOf(account) && (to.role === "trash" || to.role === "junk")) ? null : to.id;
    };
    const ids = new Set(gone.map((e) => e.id));
    emails = afterMove(emails, gone, isHere, shownIn);
    picked = picked.filter((id) => !ids.has(id));
    if (!reading || !ids.has(reading.id)) {
      // The frame goes on to the next one.
      const at = before.findIndex((e) => e.key === document.activeElement?.closest("[data-entry]")?.getAttribute("data-entry"));
      if (at === -1 || !ids.has(before[at]!.email.id)) return;
      const next = before.slice(at + 1).find((b) => entries.some((e) => e.key === b.key)) ?? entries.at(-1);
      if (next) void tick().then(() => focusEntry(next.key));
      return;
    }
    const stays = (entry: Entry) => entries.some((e) => e.key === entry.key);
    if (index !== -1 && stays(before[index]!) && !whole) return;
    const next = before.slice(index + 1).find(stays) ?? before.slice(0, Math.max(index, 0)).filter(stays).at(-1);
    // After several, none opens: the user was not reading.
    if (several || !next) void read(null);
    else void read(entries.find((e) => e.key === next.key)!.email, next.whole, true);
  }

  /** What was done, and to how many messages if there were several. */
  const doneTo = (count: number, done: string) => (count > 1 ? t("toast.several", { count, done }) : done);

  /** Moves messages out of the open folder into `target`, with Undo; `none` says that an account has no such folder. */
  async function moveTo(target: Target, done: string, moving = targets(), none = "") {
    if (!open) return;
    if (moving.some((e) => !target(e.account))) error = none;
    moving = moving.filter((e) => target(e.account) && !e.mailboxes.includes(target(e.account)!.id));
    if (!moving.length) return;
    const folder = open;
    const wasOpen = moving.some((e) => e.id === reading?.id);
    if (wasOpen) notice();
    const chose = { picks: moving.some((e) => picked.includes(e.id)), wasOpen, whole };
    const before = $state.snapshot(moving) as Mail[];
    const from = new Map(sources(folder).map((f) => [f.account, f.mailbox]));
    const was = emails;
    takeOut(moving, target);
    const ids = moving.map((e) => e.id);
    notify(doneTo(ids.length, done), () =>
      backAgain(folder, was, ids, chose, () => tellEach(before, (account, _, own) => {
        // Those that were in one folder only go back together.
        const single = own.filter((e) => e.mailboxes.length === 1);
        const homes = new Set(single.map((e) => e.mailboxes[0]!));
        return Promise.all([
          ...[...homes].map((to) => dockpost.mail.move({ account, emails: single.filter((e) => e.mailboxes[0] === to).map(idOf), to })),
          ...own.filter((e) => e.mailboxes.length !== 1).map((e) => dockpost.mail.update({ ...refOf(e), mailboxes: e.mailboxes })),
        ]);
      })),
    );
    try {
      const told = tellEach(moving, (account, emails) => dockpost.mail.move({ account, emails, from: from.get(account), to: target(account)!.id }));
      // The device counts at once, the servers answer later.
      for (const account of byAccount(moving).keys()) void refreshCounts(account).catch(() => {});
      await told;
    } catch (e) {
      toast = null;
      error = errorMessage(e);
      await load();
    }
  }

  /** What was open or picked of messages before they left the list. */
  interface Chose {
    picks: boolean;
    wasOpen: boolean;
    whole: boolean;
  }

  /** Shows messages in the list again as they were, open or picked, while the servers are told. */
  async function backAgain(folder: Place, was: Mail[], ids: string[], { picks, wasOpen, whole }: Chose, tell: () => Promise<unknown>) {
    const known = tell();
    if (keyOfFolder(open) === keyOfFolder(folder)) {
      const now = new Map(emails.map((e) => [e.id, e]));
      const [before, back] = [new Set(was.map((e) => e.id)), new Set(ids)];
      emails = [...emails.filter((e) => !before.has(e.id)), ...was.flatMap((e) => (back.has(e.id) ? [e] : (now.get(e.id) ?? [])))];
      if (picks && ids.length > 1) picked = ids;
      else if (picks || wasOpen) void read(emails.find((e) => e.id === ids[0]) ?? null, whole);
    }
    await known.finally(load);
  }

  const canSnooze = (emails: Mail[]) =>
    emails.length > 0 && emails.every((e) => folderOf("snoozed", e.account) !== undefined || accounts.some((a) => a.id === e.account && a.features.includes("folders")));

  /** Has messages wait until a time, out of sight, with Undo; those that wait already get the new time. */
  async function snooze(until: Date, moving: Mail[]) {
    if (!moving.length || !open) return;
    const ids = moving.map((e) => e.id);
    const at = until.toISOString();
    if (role() === "snoozed") {
      for (const email of emails) if (ids.includes(email.id)) email.snoozedUntil = at;
      notify(doneTo(ids.length, t("toast.snoozed", { when: when(at) })));
    } else {
      const wasOpen = moving.some((e) => e.id === reading?.id);
      if (wasOpen) notice();
      const chose = { picks: moving.some((e) => picked.includes(e.id)), wasOpen, whole };
      const [was, folder] = [emails, open];
      takeOut(moving, (account) => folderOf("snoozed", account));
      notify(doneTo(ids.length, t("toast.snoozed", { when: when(at) })), () => backAgain(folder, was, ids, chose, () => tellEach(moving, (account, emails) => dockpost.mail.unsnooze({ account, emails }))));
    }
    try {
      await tellEach(moving, (account, emails) => dockpost.mail.snooze({ account, emails, until: at }));
    } catch (e) {
      toast = null;
      error = errorMessage(e);
      await load();
    }
  }

  /** Brings snoozed messages back at once. */
  async function unsnooze(back: Mail[]) {
    if (!back.length) return;
    takeOut(back);
    notify(doneTo(back.length, t("toast.unsnoozed")));
    try {
      await tellEach(back, (account, emails) => dockpost.mail.unsnooze({ account, emails }));
    } catch (e) {
      toast = null;
      error = errorMessage(e);
      await load();
    }
  }

  /** What a row offers while it is pointed at. */
  function quick(emails: Mail[]) {
    const seen = emails.every((e) => e.flags.seen);
    const remove = { icon: "trash", label: t("message.delete"), run: () => trash(emails) } as const;
    if (role() === "drafts") return [remove];
    return [
      { icon: seen ? "unread" : "read", label: t(seen ? "message.markUnread" : "message.markRead"), run: () => toggle("seen", emails) } as const,
      ...(role() === "archive" ? [] : [{ icon: "archive", label: t("message.archive"), run: () => archive(emails) } as const]),
      remove,
    ];
  }

  const movedTo = (target: Mailbox) => t("toast.moved", { name: target.name });

  function archive(emails = targets()) {
    return moveTo((account) => folderOf("archive", account), t("toast.archived"), emails, t("archive.none"));
  }

  /** Moves the messages to the trash; those already there are removed for good, after asking. */
  function trash(emails = targets()) {
    const inTrash = emails.filter((e) => role() === "trash" && isHere(e));
    if (inTrash.length) {
      removing = inTrash;
      return;
    }
    return moveTo((account) => folderOf("trash", account), t("toast.trashed"), emails, t("trash.none"));
  }

  async function removeForGood() {
    const gone = removing;
    removing = null;
    if (!gone) return;
    takeOut(gone);
    try {
      await tellEach(gone, (_, __, own) => Promise.all(own.map((email) => dockpost.mail.remove(refOf(email)))));
      notify(doneTo(gone.length, t("toast.removed")));
    } catch (e) {
      error = errorMessage(e);
      await load();
    }
  }

  /** Moves the messages to the junk folder, or from there back to the Inbox. */
  function junk(emails = targets()) {
    const target: Target = (account) => folderOf(role() === "junk" ? "inbox" : "junk", account);
    const named = emails.map((e) => target(e.account)).find((f) => f);
    return moveTo(target, named ? movedTo(named) : "", emails, t("junk.none"));
  }

  /** Opens the menu for messages at the pointer, or below what the keyboard asked for it on. */
  function openMenuFor(event: MouseEvent, aim: Aim) {
    event.preventDefault();
    const at = (event.currentTarget as Element).getBoundingClientRect();
    const byPointer = event.type === "contextmenu" && (event.clientX > 0 || event.clientY > 0);
    menu = { kind: "more", x: byPointer ? event.clientX : at.left, y: byPointer ? event.clientY : at.bottom + 4, aim };
  }

  /** The menu for an entry of the list: for all picked messages if it is one of them. */
  const openEntryMenu = (event: MouseEvent, entry: Entry) =>
    openMenuFor(event, isPicked(entry) && chosen.length > 1 ? { key: entry.key, email: null, emails: chosen } : entry);

  function openViewMenu() {
    const at = document.getElementById("view")?.getBoundingClientRect();
    if (at) menu = { kind: "view", x: at.left, y: at.bottom + 4 };
  }

  function openMenu(kind: "more" | "move" | "snooze") {
    const entry = chosen.length ? undefined : framed();
    const at = document.getElementById(entry && entry.key !== current ? entry.key : "more")?.getBoundingClientRect();
    if (kind === "move" && byAccount(targets()).size > 1) return void (error = t("move.oneAccount"));
    if (targets().length && at) menu = { kind, x: at.left, y: at.bottom + 4, aim: entry && entry.key !== current ? entry : undefined };
  }

  function menuItems({ kind, x, y, aim }: NonNullable<typeof menu>): MenuItem[] {
    if (kind === "view") {
      return [
        { label: t("list.group"), checked: grouping, run: () => group(!grouping) },
        { label: t("list.onlyUnread"), checked: filter === "unread", run: () => showOnly("unread"), apart: true },
        { label: t("list.onlyFlagged"), checked: filter === "flagged", run: () => showOnly("flagged") },
      ];
    }
    const emails = aim?.emails ?? targets();
    if (!emails.length || !open) return [];
    if (kind === "move") {
      const [account, other] = byAccount(emails).keys();
      if (other !== undefined) return [];
      // ponytail: the server's order, flat; the user's own arrangement lives in Folders.svelte.
      return arrange(folders[account!] ?? [], NO_SETTINGS)
        .filter((f) => f.id !== homeOf(account!) && f.role !== "drafts" && f.role !== "sent" && f.role !== "snoozed")
        .map((f) => ({ label: f.name, run: () => moveTo(() => f, movedTo(f), emails) }));
    }
    if (kind === "snooze") {
      return [
        ...suggestions().map((s) => ({ label: t(`later.${s.id}`, { time: time(s.at) }), run: () => snooze(s.at, emails) })),
        { label: t("snooze.pick"), run: () => (snoozing = emails), apart: true },
      ];
    }
    const item = (label: string, id: string, run: () => unknown) => ({ label: t(label), shortcut: actions[id]!.key, run });
    // The rest is for one message.
    const one = aim ? aim.email : chosen.length ? null : reading;
    const writing = one && !isDraft(one);
    return [
      // What the toolbar has for the open message.
      ...(aim && writing
        ? [
            item("message.reply", "reply", () => answer("reply", one)),
            item("message.replyAll", "reply-all", () => answer("all", one)),
            item("message.forward", "forward", () => answer("forward", one)),
          ]
        : []),
      ...(aim ? [{ ...item("message.archive", "archive", () => archive(emails)), apart: !!writing }, item("message.delete", "delete", () => trash(emails))] : []),
      // A folder belongs to one account.
      { ...item("message.move", "move", () => (menu = { kind: "move", x, y, aim })), disabled: byAccount(emails).size > 1 },
      ...(canSnooze(emails) ? [item("message.snooze", "snooze", () => (menu = { kind: "snooze", x, y, aim }))] : []),
      ...(role() === "snoozed" ? [{ label: t("message.unsnooze"), run: () => unsnooze(emails) }] : []),
      item(role() === "junk" ? "message.notJunk" : "message.junk", "junk", () => junk(emails)),
      item(emails.every((e) => e.flags.seen) ? "message.markUnread" : "message.markRead", "toggle-read", () => toggle("seen", emails)),
      item(emails.every((e) => e.flags.flagged) ? "message.unflag" : "message.flag", "toggle-flag", () => toggle("flagged", emails)),
      ...(writing ? single(one).map((it, index) => ({ ...it, apart: index === 0 })) : []),
      ...(aim || !one ? [] : [item(focus ? "message.exitFocus" : "message.focus", "focus", () => (focus = !focus))]),
    ];
  }

  function single(email: Mail): MenuItem[] {
    return [
      ...offered.map((action) => ({ label: action.title, run: () => handOver(action, email) })),
      ...(email.from[0] && ruled(email.account) ? [{ label: t("message.rule"), run: () => openRules(email.account, email.from[0]?.email) }] : []),
      { label: t("message.print"), shortcut: actions.print!.key, run: () => print(email) },
      { label: t("message.window"), shortcut: actions.window!.key, run: () => openWindow(email) },
      ...(accounts.some((a) => a.id === email.account && a.features.includes("source"))
        ? [
            { label: t("message.source"), run: () => (sourceOf = refOf(email)) },
            { label: t("message.saveFile"), run: () => saveFile(refOf(email)) },
          ]
        : []),
    ];
  }

  async function saveFile(ref: EmailRef | null) {
    if (!ref) return;
    try {
      notify(t("attachments.saved", { name: (await dockpost.mail.saveMessage(ref)).name }));
    } catch (e) {
      error = errorMessage(e);
    }
  }

  const ruled = (account: string | undefined) => accounts.find((a) => a.id === account && a.features.includes("rules"));

  /** Opens an account's rules for incoming mail: the open one's, or those of the first that has any. */
  function openRules(id = open?.account, from?: string) {
    const account = ruled(id) ?? accounts.find((a) => a.features.includes("rules"));
    if (account) ruling = { account, from };
    else error = t("rules.unsupported");
  }

  function print(email = oneMessage()) {
    const ref = email && refOf(email);
    const isOpen = email?.id === reading?.id;
    if (email && ref) printMessage(dockpost, ref, email, isOpen ? recipients : null, isOpen ? message : null).catch((e) => (error = errorMessage(e)));
  }

  /** Shows the folders as they are after a change; one that is gone cannot stay open. */
  async function foldersChanged(account: string, done: string) {
    notify(done);
    try {
      await refreshCounts(account);
    } catch (e) {
      error = errorMessage(e);
    }
    const gone = open?.account === account && !folders[account]?.some((f) => f.id === open?.mailbox);
    const inbox = folders[account]?.find((f) => f.role === "inbox");
    if (gone && inbox) await openFolder(account, inbox.id);
  }

  async function undo() {
    const action = toast?.undo ?? undoable;
    if (!action) return;
    toast = null;
    undoable = undefined;
    try {
      await action();
    } catch (e) {
      error = errorMessage(e);
    }
  }

  const roleOf = (folder: Place): Mailbox["role"] | undefined => isAll(folder) ? "inbox" : folders[folder.account]?.find((f) => f.id === folder.mailbox)?.role;
  const role = () => (open ? roleOf(open) : null);
  const title = $derived.by(() => (isAll(open) ? t("folders.all") : open ? folders[open.account]?.find((f) => f.id === open?.mailbox)?.name : null) ?? t("folders"));
  const localDraftIds = $derived(new Set([...drafts, ...outbox].map((d) => d.remoteId)));
  const listed = $derived(role() === "drafts" ? emails.filter((e) => !localDraftIds.has(idOf(e))) : emails);

  const planned = (q: QueuedMessage) => isLater(q.sendAt);

  const chosen = $derived(listed.filter((e) => picked.includes(e.id)));

  const grouped = $derived(grouping && role() !== "drafts");
  const allRows = $derived.by(() => rowsOf(listed, isHere, grouped));
  // The open message stays until the user turns to another, also once it is read.
  const rows = $derived(
    filter
      ? allRows.filter((r) => r.here.some((e) => (filter === "unread" ? !e.flags.seen : e.flags.flagged)) || r.all.some((e) => e.id === reading?.id))
      : allRows,
  );
  const entries = $derived(entriesOf(rows, expanded));
  /** The key of the list entry that is open. */
  const current = $derived(reading && keyOf(reading, whole));
  /** The one entry that Tab stops at; the arrows go on from there. */
  const stop = $derived(entries.some((e) => e.key === current) ? current : entries[0]?.key);
  /** The other messages of the open conversation, newest first. */
  const others = $derived.by((): Mail[] => {
    const open = whole ? reading : null;
    return open ? (rows.find((r) => r.key === keyOf(open, true))?.all.filter((e) => e.id !== open.id) ?? []) : [];
  });
  /** The folder of a message that a conversation shows from elsewhere. */
  const elsewhere = (email: Mail) =>
    open && !isHere(email) ? folders[email.account]?.find((f) => email.mailboxes.includes(f.id))?.name : undefined;

  function compose(message: OutgoingMessage = { to: [], subject: "", text: "" }, more: { forwarding?: Forwarded; late?: Late; unsigned?: boolean } = {}, from?: string) {
    const account = from || open?.account || accounts[0]?.id;
    if (account) composing = { account, message, ...more };
  }

  /** The address an account writes from, which is its name. */
  const addressOf = (account: string) => accounts.find((a) => a.id === account)?.name ?? "";
  /** All addresses of an account: the user is behind each of them. */
  const mine = (account: string) => [...new Set([addressOf(account), ...(accounts.find((a) => a.id === account)?.addresses ?? [])])];
  /** The open message, if it may offer to unsubscribe. Answering junk would only invite more. */
  const leavable = $derived(reading && !["sent", "drafts", "junk"].includes(role() ?? "") ? refOf(reading) : null);
  const everyone = $derived.by(() => (reading ? answerTo(reading, recipients, mine(reading.account), true) : null));
  const several = $derived(everyone !== null && everyone.to.length + everyone.cc.length > 1);

  /** Opens an answer to a message, or the message to forward, with the original below. */
  async function answer(kind: "reply" | "all" | "forward", email = oneMessage()) {
    if (!email || (composing && !(await composer?.close()))) return;
    const ref = refOf(email);
    const wasOpen = reading?.id === email.id;
    if (wasOpen) notice();
    let known = wasOpen ? recipients : null;
    const original = dockpost.mail
      .content(ref)
      .then((content) => {
        if (!content) error = t("message.gone");
        return content;
      })
      .catch((e) => {
        error = errorMessage(e);
        return null;
      });
    // Whom an answer to all goes to, and what is forwarded, must be known first.
    let content = null;
    if (kind !== "reply") {
      const slow = setTimeout(() => (preparing = true), 150);
      try {
        known ??= await dockpost.mail.recipients(ref);
        if (kind === "all" && !known) error = t("message.replyAllUnknown");
        if (kind === "forward") content = await original;
      } catch (e) {
        error = errorMessage(e);
      } finally {
        clearTimeout(slow);
        preparing = false;
      }
      if (!(kind === "all" ? known : content) || composing || (wasOpen && reading?.id !== email.id)) return;
    }
    const date = when(email.receivedAt);
    if (kind === "forward") {
      const intro = [
        t("forward.intro"),
        t("forward.from", { from: formatRecipients(email.from) }),
        t("forward.date", { when: date }),
        t("forward.subject", { subject: email.subject }),
        t("forward.to", { to: formatRecipients(known?.to ?? email.to) }),
        ...(known?.cc.length ? [t("forward.cc", { cc: formatRecipients(known.cc) })] : []),
      ];
      compose({ to: [], subject: prefixed(email.subject, "Fwd:", /^(fwd?|wg):/i), text: "", html: quote(intro, content), from: answerFrom(email, known, mine(ref.account)) }, { forwarding: { ...ref, attached: email.hasAttachment } }, ref.account);
      return;
    }
    const intro = [t("reply.intro", { when: date, sender: sender(email) })];
    const subject = prefixed(email.subject, "Re:", /^(re|aw):/i);
    const own = mine(ref.account);
    const asked = known ? undefined : dockpost.mail.recipients(ref).catch(() => null);
    const late: Late = {
      quote: original.then((content) => quote(intro, content)),
      // The sender may want answers elsewhere, which only the server knows.
      to: asked?.then((known) => known && answerTo(email, known, own, false).to),
      from: asked?.then((known) => answerFrom(email, known, own)),
    };
    compose({ ...answerTo(email, known, own, kind === "all"), from: answerFrom(email, known, own), subject, text: "", replyToEmail: ref.email }, { late }, ref.account);
  }

  function composed({ held, discarded, unplanned, unchanged }: { held?: Held; discarded?: { account: string; draft: string }; unplanned?: boolean; unchanged?: boolean }) {
    composing = null;
    if (unchanged) toast = null;
    else if (discarded) discard(discarded);
    else if (!held) notify(t(unplanned ? "toast.unplanned" : "toast.saved"));
    else notify(held.sendAt ? t("toast.later", { when: when(held.sendAt) }) : t("toast.sending"), () => edit(held), true);
    void load();
  }

  /** Removes a draft once the notice about it is gone, and until then lets the user go on writing it. */
  function discard(gone: { account: string; draft: string }) {
    discarding = [...discarding, gone.draft];
    const shows = () => (discarding = discarding.filter((id) => id !== gone.draft));
    const timer = setTimeout(async () => {
      try {
        await dockpost.mail.discardDraft(gone);
      } catch (e) {
        error = errorMessage(e);
      }
      await load();
      shows();
    }, 6000);
    notify(t("toast.discarded"), async () => {
      clearTimeout(timer);
      shows();
      if (composing && !(await composer?.close())) return;
      composing = await findDraft(dockpost, gone.account, gone.draft);
    }, true);
  }

  /** Takes a message back that is not out yet, and goes on writing it. */
  async function edit(held: Held) {
    if (composing && !(await composer?.close())) return;
    try {
      composing = await takeBack(dockpost, held);
    } catch (e) {
      error = e instanceof DockpostError && e.code === "invalid-params" ? t("toast.tooLate") : errorMessage(e);
    }
    await load();
  }

  async function sendNow(entry: Queued) {
    // Shown at once: the server may take a while to answer.
    outbox = outbox.map((q) => (q.id === entry.id ? { ...q, failed: false, sendAt: null } : q));
    try {
      await dockpost.mail.retrySend({ account: entry.account, id: entry.id });
    } catch (e) {
      error = errorMessage(e);
    }
    await load();
  }

  const actions: Record<string, { key: string; run: () => unknown }> = {
    compose: { key: "C", run: () => compose() },
    sync: { key: "G", run: syncNow },
    reply: { key: "R", run: () => answer("reply") },
    "reply-all": { key: "A", run: () => answer("all") },
    forward: { key: "L", run: () => answer("forward") },
    window: { key: "O", run: () => openWindow(oneMessage()) },
    next: { key: "J", run: () => step(1) },
    previous: { key: "K", run: () => step(-1) },
    archive: { key: "E", run: () => archive() },
    delete: { key: "Delete", run: () => trash() },
    move: { key: "V", run: () => openMenu("move") },
    snooze: { key: "B", run: () => canSnooze(targets()) && openMenu("snooze") },
    junk: { key: "!", run: () => junk() },
    more: { key: "M", run: () => openMenu("more") },
    undo: { key: "Z", run: undo },
    "toggle-read": { key: "U", run: () => toggle("seen") },
    "toggle-flag": { key: "S", run: () => toggle("flagged") },
    print: { key: "P", run: () => print() },
    rules: { key: "", run: () => openRules() },
    focus: { key: "F", run: () => (focus = !focus) },
  };
  const keys: Record<string, string> = { ArrowDown: "next", ArrowUp: "previous", Delete: "delete", Backspace: "delete" };
  for (const [id, action] of Object.entries(actions)) if (action.key) keys[action.key.toLowerCase()] = id;

  /** Moves the focus on to the folders, the list or the message; past the last, the shell takes over. */
  function nextPane(event: KeyboardEvent) {
    if (menu || removing || snoozing || sourceOf || ruling) return;
    const panes = [document.querySelector("nav"), listElement, document.querySelector("article")];
    const wanted = [".folder.active", '[data-entry][tabindex="0"]', "button:not(:disabled), input, select"];
    const at = panes.findIndex((pane) => pane?.contains(document.activeElement));
    for (let i = at + 1; i < panes.length; i++) {
      const target = [...(panes[i]?.querySelectorAll<HTMLElement>(wanted[i]!) ?? [])].find((e) => e.offsetParent);
      if (!target) continue;
      event.preventDefault();
      return target.focus();
    }
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "F6") return nextPane(event);
    const free = open && !composing && !menu && !removing && !snoozing && !sourceOf && !(event.target as Element).closest?.("input, textarea");
    if (free && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      picked = rows.flatMap((r) => r.here.map((e) => e.id));
      return;
    }
    if (free && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      void undo();
      return;
    }
    if (free && event.shiftKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      extend(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || composing || menu || removing || snoozing || sourceOf) return;
    if (event.key === "Escape") {
      if (picked.length) {
        picked = [];
        return;
      }
      focus = false;
      if (open) foldersOpen = false;
      return;
    }
    const row = rows.find((r) => r.all.length > 1 && r.all.some((e) => e.id === reading?.id));
    if (row && !picked.length && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      fold(row.key, event.key === "ArrowRight");
      return;
    }
    const id = keys[event.key];
    if (!id) return;
    event.preventDefault();
    void actions[id]?.run();
  }

  /** Answers, forwards or deletes a message from its own window, in the folder it is in. */
  async function doAsked({ what, account, email }: Asked) {
    if (composing && !(await composer?.close())) return;
    const mail = owned(account, email);
    if (!isHere(mail)) {
      if (!email.mailboxes[0]) return;
      await openFolder(account, email.mailboxes[0]);
    }
    const now = emails.find((e) => e.id === mail.id) ?? mail;
    await (what === "delete" ? trash([now]) : answer(what, now));
  }

  /** Hands the email being read to another view, which shows it and saves only what the user confirms. */
  function handOver(action: Action, email: Mail) {
    const ref = refOf(email);
    const { subject, from, receivedAt, preview } = email;
    dockpost.actions
      .invoke(action, { account: ref.account, email: ref.email, subject, from: $state.snapshot(from), receivedAt, preview })
      .catch((e) => (error = errorMessage(e)));
  }

  onMount(() => {
    Promise.all([dockpost.storage.get<boolean>("grouping"), dockpost.storage.get<boolean>("allInboxes")])
      .then(([grouped, all]) => [grouping, startsWithAll] = [grouped ?? true, all ?? false])
      .catch((e) => (error = errorMessage(e)))
      .finally(load);
    const listActions = () =>
      dockpost.actions
        .list("email")
        .then((actions) => (offered = actions))
        .catch(() => {});
    const registerCommands = () => {
      void listActions();
      const commands: Command[] = Object.entries(actions).map(([id, a]) => ({ id, title: t(`command.${id}`), ...(a.key && { shortcut: a.key }) }));
      dockpost.shell.commands(commands).catch((e) => (error = errorMessage(e)));
    };
    registerCommands();
    const offLanguage = dockpost.on("language", registerCommands);
    const offSync = dockpost.on("mail.synced", ({ account, error: failed }) => {
      if (syncing.includes(account)) {
        syncing = syncing.filter((a) => a !== account);
        if (failed) error = errorMessage(failed);
      }
      void load();
    });
    const clock = setInterval(() => (today = new Date().setHours(0, 0, 0, 0)), 60_000);
    const offProgress = dockpost.on("mail.progress", () => void load());
    const offCommand = dockpost.on("command", ({ id }) => void actions[id]?.run());
    // Another view, such as the contacts, wants to write to someone.
    const offAction = dockpost.on("action", async ({ id, data }) => {
      if (id !== "write" || (composing && !(await composer?.close()))) return;
      if (!accounts.length) await load();
      compose({ to: [data as Address], subject: "", text: "" });
    });
    // A search result: its folder, with the message open, even if the list's first page lacks it.
    const offShow = dockpost.on("show", async (data) => {
      if (data.kind === "mailbox") {
        if (composing && !(await composer?.close())) return;
        focus = false;
        return openFolder(data.account, data.mailbox);
      }
      if (data.kind !== "email") return;
      const mailbox = data.email.mailboxes[0];
      if (!mailbox || (composing && !(await composer?.close()))) return;
      focus = false;
      await openFolder(data.account, mailbox);
      if (open?.account !== data.account || open.mailbox !== mailbox) return;
      const mail = owned(data.account, data.email);
      await read(emails.find((e) => e.id === mail.id) ?? mail);
    });
    // A compose window docked again: the message goes on here.
    const offWindow = dockpost.on("windowClosed", async ({ data }) => {
      if (isAsked(data)) return doAsked(data);
      if (!isComposeWindow(data) || (composing && !(await composer?.close()))) return;
      composing = { account: data.account, draft: data.draft, message: data.message, sendAt: data.sendAt };
    });
    return () => {
      clearInterval(clock);
      offWindow();
      offAction();
      offShow();
      offSync();
      offProgress();
      offCommand();
      offLanguage();
    };
  });

</script>

<svelte:window {onkeydown} {onblur} />

{#snippet arrived(email: Mail)}
  {#if email.snoozedUntil}
    <time title={t(role() === "snoozed" ? "snooze.until" : "snooze.back", { when: when(email.snoozedUntil) })}><Icon name="clock" size={11} /> {inList(email.snoozedUntil, today)}</time>
  {:else}
    <time>{inList(email.receivedAt, today)}</time>
  {/if}
{/snippet}

{#snippet who(email: Mail)}
  <div class="who">
    <p class="muted">
      {sender(email)}{senderAddress(email) && ` <${senderAddress(email)}>`} · {when(email.receivedAt)}
      {#if leavable}
        {#key email.id}
          <Unsubscribe {dockpost} ref={leavable} from={sender(email)} ondone={() => notify(t("toast.unsubscribed"))} onmessage={(message) => compose(message, { unsigned: true }, email.account)} />
        {/key}
      {/if}
    </p>
    <Addressees to={recipients?.to ?? email.to} cc={recipients?.cc} />
  </div>
{/snippet}

{#snippet parts(emails: Mail[])}
  {#each emails as email (email.id)}
    <Part
      {dockpost}
      {email}
      place={elsewhere(email)}
      open={unfolded.includes(email.id)}
      ontoggle={() => unfold(email)}
      onreply={() => answer("reply", email)}
      onmenu={(event) => openMenuFor(event, { email, emails: [email] })}
    />
  {/each}
{/snippet}

<div class="panes" class:focus class:folders-open={foldersOpen} class:reading={composing || (reading && !chosen.length)}>
  <button class="shade" aria-label={t("folders.close")} onclick={() => (foldersOpen = false)}></button>
  <Folders
    {dockpost}
    {accounts}
    {folders}
    {open}
    all={inboxes.length > 1 ? unread : null}
    onopen={openFolder}
    onmarkread={markFolderRead}
    oncompose={() => compose()}
    onsync={syncNow}
    syncing={syncing.length > 0}
    accepts={dragged && byAccount(dragged).size === 1 ? dragged[0]!.account : null}
    onmovehere={(folder) => {
      const moving = dragged;
      // The list entry goes away with the move, and with it its `dragend`.
      dragged = null;
      if (moving && folder.role === "snoozed") snoozing = moving;
      else if (moving) void moveTo(() => folder, movedTo(folder), moving);
    }}
    onchanged={foldersChanged}
    onrules={openRules}
  />

  <section class="list" bind:this={listElement} aria-label={t("list")} aria-busy={loading}>
    <!-- In the title's place, so that the list below stays where it is. -->
    {#if chosen.length}
      <div class="bar picked" role="toolbar" aria-label={t("list.picked", { count: chosen.length })}>
        <strong role="status">{t("list.pickedCount", { count: chosen.length })}</strong>
        <span class="ends">
          <Button variant="quiet" onclick={() => archive()} aria-label={t("message.archive")} title="{t('message.archive')} (E)"><Icon name="archive" /></Button>
          <Button variant="quiet" onclick={() => trash()} aria-label={t("message.delete")} title="{t('message.delete')} (Delete)"><Icon name="trash" /></Button>
          <Button variant="quiet" id="more" onclick={() => openMenu("more")} aria-haspopup="menu" title="{t('command.more')} (M)">{t("message.more")}</Button>
          <Button variant="quiet" onclick={() => (picked = [])} aria-label={t("list.pickNone")} title="{t('list.pickNone')} (Esc)">×</Button>
        </span>
      </div>
    {:else}
      <div class="bar" class:none={!open}>
        <span class="narrow"><Button variant="quiet" onclick={() => (foldersOpen = true)} aria-label={t("folders")}><Icon name="menu" />{title}</Button></span>
        <strong class="wide">{title}</strong>
        <span class="ends">
          {#if open && role() !== "drafts"}<Button variant="quiet" id="view" onclick={openViewMenu} aria-haspopup="menu">{t("list.view")}</Button>{/if}
          <span class="narrow"><Button variant="quiet" onclick={() => compose()} aria-label={t("command.compose")} title="{t('command.compose')} (C)"><Icon name="compose" /></Button></span>
        </span>
      </div>
    {/if}
    {#if filter}
      <p class="filter" role="status">
        {t(filter === "unread" ? "list.onlyUnread" : "list.onlyFlagged")}
        <Button variant="quiet" onclick={() => showOnly(null)}>{t("list.showAll")}</Button>
      </p>
    {/if}
    {#if accounts.some((a) => a.firstSync)}<p class="muted" role="status">{t("list.firstSync")}</p>{/if}
    {#if loadError}<p class="error" role="alert">{loadError}</p>{/if}
    {#if error}
      <p class="error" role="alert">
        {error}
        <button class="dismiss" aria-label={t("error.dismiss")} onclick={() => (error = null)}>×</button>
      </p>
    {/if}
    <!-- Planned ones are drafts until their time comes. -->
    {#each outbox.filter((q) => q.failed || !q.sendAt || (planned(q) && role() === "drafts")) as entry (entry.id)}
      {@const account = entry.account}
      <div class="outbox" class:failed={entry.failed} role="status">
        {#if entry.failed}
          <span><strong>{t("outbox.failed")}</strong> {entry.subject || t("noSubject")} · {entry.error ? errorMessage(entry.error) : ""}</span>
          <span class="actions">
            <Button onclick={() => sendNow(entry)}>{t("outbox.retry")}</Button>
            <Button onclick={() => edit({ account, id: entry.id })}>{t("outbox.edit")}</Button>
          </span>
        {:else if entry.sendAt}
          <span><strong>{t("outbox.later", { when: when(entry.sendAt) })}</strong> {entry.subject || t("noSubject")}</span>
          <span class="actions">
            <Button onclick={() => sendNow(entry)}>{t("outbox.now")}</Button>
            <Button onclick={() => edit({ account, id: entry.id, sendAt: entry.sendAt! })}>{t("outbox.edit")}</Button>
          </span>
        {:else}
          <span><strong>{t("outbox.waiting")}</strong> {entry.subject || t("noSubject")}</span>
        {/if}
      </div>
    {/each}
    {#if role() === "drafts"}
      <ul aria-label={t("drafts.local")}>
        {#each drafts.filter((d) => !discarding.includes(d.id)) as draft (draft.id)}
          <li>
            <button onclick={() => write(draft.id)}>
              <span class="text">
                <span class="row">
                  <span class="from">
                    {t("drafts.to", { names: names(draft.message.to) || t("drafts.nobody") })}
                  </span>
                  <time>{draft.saved ? "" : t("drafts.notSaved")}</time>
                </span>
                <span class="subject">{draft.message.subject || t("noSubject")}</span>
                <span class="preview">{draft.message.text}</span>
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if loading}
      <ul class="skeleton" aria-hidden="true">
        {#each { length: 8 }, i (i)}
          <li><span class="avatar"></span><span class="text"><span></span><span></span><span></span></span></li>
        {/each}
      </ul>
    {:else if open && listed.length === 0 && !(role() === "drafts" && (drafts.length || outbox.some(planned)))}<p class="muted">{t("list.empty")}</p>{/if}
    <!-- Another folder's rows are swapped at once; only those that leave this one slide out. -->
    {#key keyOfFolder(open)}
      <ul>
        {#each rows as { key, lead: email, all, here } (key)}
          {@const many = all.length > 1}
          {@const entry = { key, email, whole: many, emails: here }}
          {@const person = role() === "sent" ? email.to[0] : email.from[0]}
          {@const isExpanded = many && expanded.includes(key)}
          {@const active = chosen.length ? isPicked(entry) : many ? (whole ? current === key : !isExpanded && all.some((e) => e.id === reading?.id)) : reading?.id === email.id}
          <li
            draggable="true"
            ondragstart={(e) => {
              dragged = isPicked(entry) ? chosen : $state.snapshot(here);
              e.dataTransfer?.setData("text/plain", email.subject);
            }}
            ondragend={() => (dragged = null)}
            out:slide={{ duration: motion ? 180 : 0 }}
          >
            <div class="entry" id={many ? key : keyOf(email, false)}>
              <button class="message" data-entry={many ? key : keyOf(email, false)} tabindex={stop === (many ? key : keyOf(email, false)) ? 0 : -1} class:active class:aimed={menu?.aim?.key === (many ? key : keyOf(email, false))} class:picked={isPicked(entry)} aria-pressed={chosen.length ? isPicked(entry) : undefined} class:unread={all.some((e) => !e.flags.seen)} onclick={(e) => click(e, many ? entry : { ...entry, key: keyOf(email, false) })} ondblclick={() => openWindow(email)} oncontextmenu={(e) => openEntryMenu(e, many ? entry : { ...entry, key: keyOf(email, false) })}>
                <span class="avatar" style:--hue={hue(person?.email ?? "")} aria-hidden="true" title={t("list.pick")}><span>{initials(person)}</span></span>
                <span class="text">
                  <span class="row">
                    <span class="from">{#if all.some((e) => e.flags.flagged)}<span class="flag" aria-label={t("list.flagged")}>⚑</span>{/if}{role() === "sent" ? t("drafts.to", { names: names(email.to) || t("drafts.nobody") }) : many ? writers(all, mine(email.account), t("list.me")) : sender(email)}</span>
                    <span class="meta">
                      {#if many}<span class="count" aria-label={t("list.count", { count: all.length })}>{all.length}</span>{/if}
                      {#if all.some((e) => !e.flags.seen)}<span class="dot" aria-label={t("list.unread")}></span>{/if}
                      {#if all.some((e) => e.hasAttachment)}<span class="clip" role="img" aria-label={t("attachments")} title={t("attachments")}><Icon name="paperclip" size={12} /></span>{/if}
                      {@render arrived(email)}
                    </span>
                  </span>
                  <span class="subject">{email.subject || t("noSubject")}</span>
                  <span class="preview">{email.preview}</span>
                  {#if isAll(open)}<span class="place" title={addressOf(email.account)}>{addressOf(email.account)}</span>{/if}
                </span>
              </button>
              {#if !chosen.length}
                <!-- For the pointer alone: with the keyboard, E, Delete and U do the same. -->
                <div class="quick">
                  {#each quick(here) as { icon, label, run } (icon)}
                    <button tabindex="-1" aria-label={label} title={label} onclick={run}><Icon name={icon} size={15} /></button>
                  {/each}
                </div>
              {/if}
              {#if many}
                <button class="fold" tabindex="-1" class:expanded={isExpanded} aria-expanded={isExpanded} aria-label={t(isExpanded ? "list.fold" : "list.unfold")} title={t(isExpanded ? "list.fold" : "list.unfold")} onclick={() => fold(key, !isExpanded)}>
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" /></svg>
                </button>
              {/if}
            </div>
            {#if isExpanded}
              <ul class="messages" aria-label={t("list.conversation")}>
                {#each all as one (one.id)}
                  {@const part = { key: keyOf(one, false), email: one, whole: false, emails: [one] }}
                  {@const place = elsewhere(one)}
                  <li
                    id={part.key}
                    draggable="true"
                    ondragstart={(e) => {
                      e.stopPropagation();
                      dragged = isPicked(part) ? chosen : [one];
                      e.dataTransfer?.setData("text/plain", one.subject);
                    }}
                  >
                    <button class="message" data-entry={part.key} tabindex={stop === part.key ? 0 : -1} class:active={chosen.length ? isPicked(part) : current === part.key} class:aimed={menu?.aim?.key === part.key} aria-pressed={chosen.length ? isPicked(part) : undefined} class:unread={!one.flags.seen} onclick={(e) => click(e, part)} ondblclick={() => openWindow(one)} oncontextmenu={(e) => openEntryMenu(e, part)}>
                      <span class="text">
                        <span class="row">
                          <span class="from">{sender(one)}</span>
                          <span class="meta">
                            {#if place}<span class="place">{place}</span>{/if}
                            {#if !one.flags.seen}<span class="dot" aria-label={t("list.unread")}></span>{/if}
                            {#if one.hasAttachment}<span class="clip" role="img" aria-label={t("attachments")} title={t("attachments")}><Icon name="paperclip" size={12} /></span>{/if}
                            {@render arrived(one)}
                          </span>
                        </span>
                        <span class="preview">{one.preview}</span>
                      </span>
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
      {#if hasMore}<div class="end" use:nearEnd></div>{/if}
    {/key}
  </section>

  <article aria-label={t("message")} class:conversation={!composing && !chosen.length && others.length > 0}>
    {#if composing}
      {#key composing}
        <Compose
          bind:this={composer}
          {dockpost}
          account={composing.account}
          draft={composing.draft}
          message={composing.message}
          forwarding={composing.forwarding}
          late={composing.late}
          planned={composing.sendAt}
          unsigned={composing.unsigned}
          resumed={composing.resumes !== undefined}
          onclose={composed}
          move={detach}
        />
      {/key}
    {:else if preparing}
      <Placeholder label={t("message.loading")} lines={7} />
    {:else if chosen.length}
      <p class="muted empty">{t("list.picked", { count: chosen.length })}</p>
    {:else if reading}
      {@const newer = others.filter((e) => e.receivedAt > reading!.receivedAt)}
      <header>
        <div>
          <h1>{reading.subject || t("noSubject")}</h1>
          {#if !newer.length}{@render who(reading)}{/if}
        </div>
        <div class="tools">
          <span class="back"><Button variant="quiet" onclick={() => read(null)} aria-label={t("message.back")} title={t("message.back")}><Icon name="back" /></Button></span>
          <Button variant="quiet" onclick={() => answer("reply")} title="{t('message.reply')} (R)">{t("message.reply")}</Button>
          <Button variant="quiet" onclick={() => answer("all")} disabled={!several} title="{t('message.replyAll')} (A)">{t("message.replyAll")}</Button>
          <Button variant="quiet" onclick={() => answer("forward")} title="{t('message.forward')} (L)">{t("message.forward")}</Button>
          <Button variant="quiet" onclick={() => archive()} title="{t('message.archive')} (E)">{t("message.archive")}</Button>
          <Button variant="quiet" onclick={() => trash()} title="{t('message.delete')} (Delete)">{t("message.delete")}</Button>
          <Button variant="quiet" id="more" onclick={() => openMenu("more")} aria-haspopup="menu" title="{t('command.more')} (M)">{t("message.more")}</Button>
          {#if focus}<Button variant="quiet" onclick={() => (focus = false)} title="{t('message.exitFocus')} (F)">{t("message.exitFocus")}</Button>{/if}
        </div>
      </header>
      {@render parts(newer)}
      {#if newer.length}{@render who(reading)}{/if}
      {@const ref = refOf(reading)}
      {#if ref}
        {#key reading.id}
          <InvitationCard {dockpost} {ref} onanswer={notice} />
          <Attachments {dockpost} {ref} expected={reading.hasAttachment} />
        {/key}
      {/if}
      {#if message?.remoteBlocked}
        <p class="banner">
          {t("message.remoteBlocked")}
          <Button onclick={() => ((loadRemote = true), redraw())}>{t("message.loadOnce")}</Button>
          <Button onclick={trustSender}>{t("message.alwaysLoad", { sender: reading.from[0]?.email ?? "" })}</Button>
        </p>
      {/if}
      {#if message}
        <iframe src={message.url} title={t("message.body")} sandbox="" referrerpolicy="no-referrer"></iframe>
      {:else if fetching}
        <Placeholder label={t("message.loading")} lines={7} />
      {/if}
      {@render parts(others.filter((e) => !newer.includes(e)))}
    {:else}
      <p class="muted empty">{t("message.select")}</p>
    {/if}
  </article>
</div>

{#if menu}
  {#key menu.kind}
    <Menu label={t(menu.kind === "move" ? "message.moveTo" : menu.kind === "snooze" ? "snooze" : menu.kind === "view" ? "list.view" : "message.more")} x={menu.x} y={menu.y} items={menuItems(menu)} onclose={() => (menu = null)} />
  {/key}
{/if}

{#if removing}
  <dialog aria-labelledby="remove-title" {@attach (dialog: HTMLDialogElement) => dialog.showModal()} onclose={() => (removing = null)}>
    {#if removing.length > 1}
      <h2 id="remove-title">{t("remove.titleSeveral", { count: removing.length })}</h2>
      <p>{t("remove.textSeveral")}</p>
    {:else}
      <h2 id="remove-title">{t("remove.title")}</h2>
      <p>{t("remove.text", { subject: removing[0]?.subject || t("noSubject") })}</p>
    {/if}
    <div class="answers">
      <Button onclick={() => (removing = null)}>{t("remove.cancel")}</Button>
      <Button variant="primary" onclick={removeForGood}>{t("remove.confirm")}</Button>
    </div>
  </dialog>
{/if}

{#if ruling}
  <Rules {dockpost} account={ruling.account} folders={folders[ruling.account.id] ?? []} from={ruling.from} onclose={() => (ruling = null)} onchanged={() => void load()} />
{/if}

{#if sourceOf}
  <SourceDialog {dockpost} ref={sourceOf} onclose={() => (sourceOf = null)} onsave={() => (void saveFile(sourceOf), (sourceOf = null))} />
{/if}

{#if snoozing}
  <SnoozeDialog
    onclose={() => (snoozing = null)}
    onpick={(until) => {
      const emails = snoozing!;
      snoozing = null;
      void snooze(until, emails);
    }}
  />
{/if}

{#if toast}
  <Toast>
    {toast.text}
    {#snippet action()}
      {#if toast?.undo}<Button onclick={undo}>{t("toast.undo")}</Button>{/if}
    {/snippet}
  </Toast>
{/if}

<style>
  .panes {
    display: flex;
    height: 100vh;
  }
  .list {
    width: 320px;
    flex: none;
    box-sizing: border-box;
    overflow-y: auto;
    border-right: 1px solid var(--line);
  }
  article {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  ul {
    list-style: none;
    margin: 0 0 16px;
    padding: 0;
  }
  li button {
    all: unset;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    cursor: pointer;
  }
  .list li button {
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line);
  }
  .entry {
    position: relative;
  }
  .list .quick {
    position: absolute;
    top: 4px;
    right: 8px;
    display: none;
    gap: 2px;
    padding-left: 6px;
    border-radius: 8px;
    background: var(--hover);
  }
  /* Only where something can point without pressing: a finger would hit them by accident. */
  @media (hover: hover) {
    .entry:hover .quick {
      display: flex;
    }
  }
  .list .quick button {
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    justify-content: center;
    align-items: center;
  }
  .list .quick button:hover {
    background: color-mix(in srgb, var(--accent) 18%, var(--paper));
  }
  .end {
    height: 1px;
  }
  .messages {
    margin: 0;
  }
  .list .messages button {
    padding: 7px 14px 7px 58px;
  }
  /* Below the avatar, which picks the conversation. */
  .list li button.fold {
    position: absolute;
    left: 14px;
    bottom: 2px;
    width: 34px;
    padding: 4px 0;
    border: 0;
    border-radius: 6px;
    justify-content: center;
    color: var(--muted);
  }
  .fold svg {
    transition: rotate var(--fast, 140ms) ease;
  }
  .fold.expanded svg {
    rotate: 90deg;
  }
  .skeleton li {
    display: flex;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line);
  }
  .skeleton .avatar {
    background: color-mix(in srgb, var(--muted) 30%, transparent);
  }
  .skeleton .text {
    gap: 8px;
    padding: 4px 0;
  }
  .skeleton .text span {
    height: 9px;
    width: 45%;
    border-radius: 5px;
    background: color-mix(in srgb, var(--muted) 30%, transparent);
  }
  .skeleton .text span:nth-child(2) {
    width: 75%;
  }
  .skeleton .text span:nth-child(3) {
    width: 90%;
  }
  @media (prefers-reduced-motion: no-preference) {
    .skeleton {
      animation: wait 1.2s ease-in-out infinite alternate;
    }
  }
  @keyframes wait {
    to {
      opacity: 0.45;
    }
  }
  .fold path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .count {
    padding: 0 6px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--ink) 12%, transparent);
    font-size: 11px;
    font-weight: 600;
  }
  .place {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 11px;
  }
  .avatar {
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 13px;
    font-weight: 600;
    color: #fff;
    background: hsl(var(--hue) 45% 46%);
  }
  /* The avatar is where a message is picked: a check shows there when pointed at and while picked. */
  .avatar:hover span,
  .picked .avatar span {
    display: none;
  }
  .avatar:hover::after,
  .picked .avatar::after {
    content: "✓";
  }
  .picked .avatar {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .list > .picked {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--paper);
  }
  .picked strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }
  li button:hover {
    background: var(--hover);
  }
  /* Inside, as the list cuts off what is around it. */
  li button.message:focus-visible {
    outline-offset: -2px;
  }
  li button.aimed {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  li button.active {
    background: var(--hover);
    box-shadow: inset 3px 0 var(--accent);
  }
  li button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .from,
  .subject,
  .preview {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .list button:not(.unread) .subject {
    color: var(--muted);
  }
  .unread .from,
  .unread .subject {
    font-weight: 700;
  }
  .unread time {
    color: var(--accent);
    font-weight: 600;
  }
  time,
  .preview {
    color: var(--muted);
    font-size: 12px;
  }
  header {
    display: grid;
    gap: 8px;
    padding: 16px 20px 8px;
    border-bottom: 1px solid var(--line);
  }
  /* A row of their own, so a narrow reader keeps the subject readable. */
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-left: -8px;
  }
  .focus :global(nav),
  .focus .list {
    display: none;
  }
  .shade,
  .narrow,
  .back {
    display: none;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 4px 4px 14px;
    border-bottom: 1px solid var(--line);
  }
  .bar.none {
    display: none;
  }
  .ends {
    display: flex;
  }
  .bar :global(button),
  .back :global(button) {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  /* Too narrow for three columns: the folders lie over the list when asked for. */
  @media (max-width: 959px) {
    .bar,
    .bar.none {
      display: flex;
      padding: 6px 4px;
    }
    .narrow {
      display: block;
    }
    .wide {
      display: none;
    }
    .panes :global(nav) {
      display: none;
    }
    .folders-open :global(nav) {
      display: block;
      position: fixed;
      inset: 0 auto 0 0;
      z-index: 9;
      max-width: calc(100vw - 48px);
      box-shadow: var(--shadow);
    }
    .folders-open .shade {
      display: block;
      position: fixed;
      inset: 0;
      z-index: 8;
      border: 0;
      background: rgb(0 0 0 / 0.25);
    }
  }
  /* Too narrow for two: either the list or the message. */
  @media (max-width: 719px) {
    .panes:not(.reading) article,
    .reading .list {
      display: none;
    }
    .list {
      width: 100%;
      border-right: 0;
    }
    .back {
      display: block;
    }
  }
  dialog {
    max-width: 420px;
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow);
    overflow-wrap: anywhere;
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.25);
  }
  h2 {
    margin: 0;
    font-size: 16px;
  }
  .answers {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .flag {
    color: var(--accent);
    margin-right: 4px;
  }
  h1 {
    margin: 0 0 4px;
    font-size: 17px;
  }
  .who .muted {
    margin: 0;
  }
  .outbox {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 14px;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
    font-size: 13px;
    flex-wrap: wrap;
    overflow-wrap: anywhere;
  }
  .outbox.failed strong {
    color: var(--danger, #c2362f);
  }
  .outbox .actions {
    display: flex;
    gap: 4px;
    flex: none;
  }
  .banner {
    margin: 0;
    padding: 8px 20px;
    display: flex;
    align-items: center;
    gap: 10px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    font-size: 13px;
  }
  .conversation {
    overflow-y: auto;
  }
  .conversation > header {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--paper);
  }
  .conversation > iframe {
    flex: 1 0 50vh;
    border-bottom: 1px solid var(--line);
  }
  .conversation > .who {
    padding: 10px 20px 8px;
    border-bottom: 1px solid var(--line);
  }
  iframe {
    flex: 1;
    width: 100%;
    border: 0;
    background: var(--paper);
  }
  .muted {
    color: var(--muted);
    margin: 8px;
  }
  .empty {
    margin: auto;
    padding: 0 24px;
    text-align: center;
  }
  .error {
    color: var(--danger, #c2362f);
    margin: 8px 14px;
  }
  .dismiss {
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .filter {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0;
    padding: 4px 8px 4px 16px;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
  }
  .clip {
    display: inline-flex;
    color: var(--muted);
  }
</style>
