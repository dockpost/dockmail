<script module lang="ts">
  import type { EmailRef, Recipient } from "@dockpost/sdk";

  /** An email being forwarded, and whether it is known to bring attachments. */
  export type Forwarded = EmailRef & { attached?: boolean };

  /** What an answer still waits for when its form opens: the original to quote, empty if there is none, and better addressees. */
  export interface Late {
    quote: Promise<string>;
    to?: Promise<Recipient[] | null>;
    from?: Promise<string | undefined>;
  }
</script>

<script lang="ts">
  import { Button } from "@dockpost/components";
  import { type Account, bringsFiles, type DraftFile, type OutgoingMessage, type Dockpost } from "@dockpost/sdk";
  import { onMount, tick } from "svelte";

  import AddressInput from "./AddressInput.svelte";
  import { formatRecipients, parseRecipients } from "./addresses";
  import { fromText, toLines, toText } from "./richtext";
  import { type ComposeWindow, fileSize, time, when } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";
  import Placeholder from "./Placeholder.svelte";
  import { ownLines, type Template } from "./templates";
  import Templates from "./Templates.svelte";
  import { fields, type Held, suggestions, UNDO_MS } from "./later";

  let {
    dockpost,
    account,
    draft = $bindable(),
    message,
    forwarding,
    late,
    planned,
    unsigned = false,
    resumed = false,
    onclose,
    move,
  }: {
    dockpost: Dockpost;
    account: string;
    draft?: string;
    message: OutgoingMessage;
    /** The email being forwarded, whose attachments go along. */
    forwarding?: Forwarded;
    /** Added to the form as it arrives. */
    late?: Late;
    /** The time the message was planned for before it was taken back to be edited. */
    planned?: string;
    /** Leaves out the signature, such as in a message to a machine. */
    unsigned?: boolean;
    /** The draft was just taken over from the server, which keeps its copy unless the user changes something. */
    resumed?: boolean;
    /** `held` is the message on its way, which can still be taken back; `discarded` is still a draft, for whoever hears of it to remove. */
    onclose: (result: { held?: Held; discarded?: { account: string; draft: string }; unplanned?: boolean; unchanged?: boolean }) => void;
    /** Moves the message to another window, after saving it: a label, and where it goes. */
    move?: { label: string; to: (state: ComposeWindow) => Promise<void> };
  } = $props();

  /** The account the message is sent from; switching moves the draft. */
  // svelte-ignore state_referenced_locally
  let from = $state(account);
  let accounts: Account[] = $state([]);
  /** The address it is from, if that is another than the account's own. */
  // svelte-ignore state_referenced_locally
  let address = $state(message.from ?? undefined);
  const own = $derived(accounts.find((a) => a.id === from)?.name);
  /** Every address of every account; one the account has lost stays until the user chooses another. */
  const senders = $derived(
    accounts.flatMap(({ id, name, addresses }) => {
      const all = addresses.length ? addresses : [name];
      const lost = id === from && address && !all.includes(address) ? [address] : [];
      return [...all, ...lost].map((email) => ({ id, email }));
    }),
  );
  const sender = $derived(senders.findIndex((s) => s.id === from && s.email === (address ?? own)));

  function chooseSender(index: number) {
    const { id, email } = senders[index]!;
    const was = address;
    address = email === accounts.find((a) => a.id === id)?.name ? undefined : email;
    if (id === from) changed();
    else void changeSender(id, was);
  }

  /** The message goes out without formatting. */
  // svelte-ignore state_referenced_locally
  let plain = $state(Boolean(draft && !message.html && message.text));

  const FORMATTED = "a, b, strong, i, em, u, s, ul, ol, blockquote, img, table, h1, h2, h3, h4, h5, h6, pre, code, font, span";

  /** Leaves only text in the editor: what is formatted is written as text. */
  function flatten() {
    for (const node of [...(editor?.children ?? [])]) {
      if (!node.matches(FORMATTED) && !node.querySelector(FORMATTED)) continue;
      const text = document.createElement("div");
      text.innerHTML = fromText(toText(node.outerHTML));
      node.replaceWith(text);
    }
  }

  function setPlain(on: boolean) {
    plain = on;
    if (on) flatten();
    dockpost.storage.set("plainText", on).catch((e) => (error = errorMessage(e)));
    changed();
  }

  onMount(() => {
    const fresh = !draft && !unsigned;
    dockpost.mail
      .accounts()
      .then((list) => {
        accounts = list;
        if (fresh) sign();
      })
      .catch((e) => (error = errorMessage(e)));
    // A message begun here is written as the last one was.
    if (!draft) {
      void dockpost.storage.get<boolean>("plainText").then((on) => {
        if (!on) return;
        plain = true;
        flatten();
      });
    }
    if (draft) {
      dockpost.mail
        .drafts(from)
        .then((list) => (files = list.find((d) => d.id === draft)?.files ?? []))
        .catch((e) => (error = errorMessage(e)));
    }
    if (!editor) return;
    editor.innerHTML = message.html ?? fromText(message.text);
    // Not `autofocus`: Svelte skips it while the button that opened the form has the focus.
    (to ? editor : toInput)?.focus();
    // Back in a draft, the user goes on where the text ends; below a quote nobody writes.
    if (draft && to && !editor.querySelector("blockquote")) {
      getSelection()?.selectAllChildren(editor);
      getSelection()?.collapseToEnd();
    }
    if (forwarding) taking = takeFiles(forwarding);
    if (late) arriving = takeLate(late);
    // On Linux the files dropped on the window wait in the core.
    return dockpost.on("filesDropped", () => {
      dropping = false;
      if (!busy) void attach("drop");
    });
  });

  /** The signature in the text, as long as the user keeps it as it was put there. */
  let signed: { element: HTMLElement; text: string } | undefined;

  /** Puts the sender's signature below the empty line at the start, above a quote; switching the sender swaps it. */
  function sign() {
    if (!editor || (signed && (!editor.contains(signed.element) || signed.element.innerText.trim() !== signed.text.trim()))) return;
    const text = accounts.find((a) => a.id === from)?.signature ?? "";
    const element = signed?.element ?? document.createElement("div");
    element.innerHTML = fromText(text);
    if (!signed && text) {
      const line = () => Object.assign(document.createElement("div"), { innerHTML: "<br>" });
      if (!editor.firstChild) editor.append(line());
      editor.firstChild!.after(line(), element);
    }
    if (signed || text) signed = { element, text };
  }

  /** Settles once all of `late` is in the form. */
  let arriving: Promise<unknown> | undefined;

  /** Puts in what arrives after the form opened; what the user wrote or chose meanwhile stays. */
  function takeLate({ quote, to: addressees, from: answering }: Late) {
    const slow = setTimeout(() => (quoting = true), 150);
    const offered = to;
    const quoted = quote.then((html) => {
      clearTimeout(slow);
      quoting = false;
      if (!html || !editor) return;
      // At the end, which leaves the cursor and the text above alone.
      editor.insertAdjacentHTML("beforeend", html);
      if (plain) flatten();
      if (draft) changed();
    });
    const addressed = addressees?.then((list) => {
      if (list && to === offered) to = formatRecipients(list);
    });
    const offeredFrom = address;
    const answered = answering?.then((email) => {
      if (address === offeredFrom && from === account) address = email === own ? undefined : email;
    });
    return Promise.all([quoted, addressed, answered]);
  }

  /** Settles once a forwarded email's attachments are in the draft. */
  let taking: Promise<void> | undefined;

  async function takeFiles({ attached, ...email }: Forwarded) {
    busy = true;
    takingFiles = attached ?? false;
    try {
      if (!(await dockpost.mail.attachments(email)).length) return;
      takingFiles = true;
      await save();
      files = await dockpost.mail.attach({ account: from, draft: draft!, from: email });
    } catch (e) {
      status = "";
      error = t("compose.filesMissing", { reason: errorMessage(e) });
    } finally {
      busy = takingFiles = false;
    }
  }

  const COPIES = ["cc", "bcc"] as const;

  // ponytail: execCommand is deprecated but the one editing API every webview has; a
  // small editor model replaces it when one of them drops it.
  const FORMATS = [
    { id: "bold", command: "bold", label: "B" },
    { id: "italic", command: "italic", label: "I" },
    { id: "list", command: "insertUnorderedList", label: "•" },
    { id: "quote", command: "formatBlock", value: "blockquote", label: "“" },
  ] as const;

  function format(command: string, value?: string) {
    editor?.focus();
    document.execCommand(command, false, value);
    changed();
  }

  /** Set while the templates show: where in the text one goes, and what the message could be kept as. */
  let choosing: { range: Range | null; written: Omit<Template, "name"> | null } | null = $state(null);

  function openTemplates() {
    const selection = getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    choosing = { range: range && editor?.contains(range.commonAncestorContainer) ? range : null, written: ownText() };
  }

  /** What the user wrote, without the signature and the original of an answer; null if that is nothing. */
  function ownText() {
    const nodes = [...(editor?.childNodes ?? [])];
    const lines = nodes.map((node) => ({
      text: node instanceof HTMLElement ? node.innerText : (node.textContent ?? ""),
      quote: node instanceof HTMLElement && (node.matches("blockquote") || node.querySelector("blockquote") !== null),
    }));
    const answers = Boolean(message.replyToEmail || forwarding || resumed);
    const own = document.createElement("div");
    own.append(...nodes.slice(0, ownLines(lines, accounts.find((a) => a.id === from)?.signature ?? "", answers)).map((node) => node.cloneNode(true)));
    return own.textContent?.trim() ? { subject: answers ? "" : subject.trim(), html: own.innerHTML } : null;
  }

  async function useTemplate(template: Template) {
    const range = choosing?.range;
    choosing = null;
    // The dialog gives the focus back first.
    await tick();
    if (!editor) return;
    editor.focus();
    if (range) {
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    } else {
      // Nothing was chosen yet: above the signature and the quote.
      getSelection()?.collapse(editor, 0);
    }
    if (plain) document.execCommand("insertText", false, toText(template.html));
    else document.execCommand("insertHTML", false, template.html);
    if (!subject.trim()) subject = template.subject;
    changed();
  }

  async function addField(click: MouseEvent, field: "cc" | "bcc") {
    // The button sits in the label of "To", which would take the focus.
    click.preventDefault();
    showing[field] = true;
    await tick();
    inputs[field]?.focus();
  }

  function startLink() {
    const selection = getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!range || !editor?.contains(range.commonAncestorContainer) || range.collapsed) {
      error = t("format.linkSelect");
      return;
    }
    error = null;
    linking = { range, url: "" };
  }

  function finishLink(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    const link = linking;
    linking = null;
    if (!link || event.key === "Escape" || !link.url.trim()) return editor?.focus();
    const url = /^(https?:|mailto:)/i.test(link.url.trim()) ? link.url.trim() : `https://${link.url.trim()}`;
    editor?.focus();
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(link.range);
    format("createLink", url);
  }
  // svelte-ignore state_referenced_locally
  let to = $state(formatRecipients(message.to));
  /** The fields for copies, which show once they are wanted. */
  // svelte-ignore state_referenced_locally
  let copies = $state({ cc: formatRecipients(message.cc), bcc: formatRecipients(message.bcc) });
  // svelte-ignore state_referenced_locally
  let showing = $state({ cc: Boolean(message.cc?.length), bcc: Boolean(message.bcc?.length) });
  let toInput: HTMLInputElement | undefined = $state();
  let inputs: { cc?: HTMLInputElement; bcc?: HTMLInputElement } = $state({});
  // svelte-ignore state_referenced_locally
  let subject = $state(message.subject);
  let editor: HTMLDivElement | undefined = $state();
  /** The selection a link is being added to, while its address is typed. */
  let linking: { range: Range; url: string } | null = $state(null);
  let files: DraftFile[] = $state([]);
  let status = $state("");
  let error: string | null = $state(null);
  let busy = $state(false);
  /** The user sent the message: the form is out of sight, and back only if that fails. */
  let leaving = $state(false);
  /** The forwarded message's attachments are on their way into the draft. */
  let takingFiles = $state(false);
  /** The original to quote is on its way, and takes a moment. */
  let quoting = $state(false);
  /** The time to send at, while the user chooses one. */
  // svelte-ignore state_referenced_locally
  let later: { date: string; time: string } | null = $state(planned ? fields(new Date(planned)) : null);
  /** Files are being dragged over the form. */
  let dropping = $state(false);
  let dropTimer: ReturnType<typeof setTimeout> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The user changed something, files included. */
  let touched = false;
  /** Not a draft from before: closed without the user having added anything, it leaves none. */
  // svelte-ignore state_referenced_locally
  const fresh = !draft;
  let written = false;

  function current(): { message: OutgoingMessage; invalid: string[] } {
    const toList = parseRecipients(to);
    const ccList = parseRecipients(copies.cc);
    const bccList = parseRecipients(copies.bcc);
    return {
      message: {
        to: toList.recipients,
        cc: ccList.recipients,
        bcc: bccList.recipients,
        subject,
        text: editor ? (plain ? toLines(editor.innerHTML) : toText(editor.innerHTML)) : message.text,
        html: editor?.textContent?.trim() && !plain ? editor.innerHTML : null,
        replyToEmail: message.replyToEmail ?? null,
        from: address ?? null,
      },
      invalid: [...toList.invalid, ...ccList.invalid, ...bccList.invalid],
    };
  }

  let saving: Promise<unknown> = Promise.resolve();

  /** One save after the other: two at once would each make a draft of their own. */
  function save(): Promise<void> {
    clearTimeout(timer);
    touched = true;
    const [account, { message }] = [from, current()];
    const next = saving.then(async () => {
      const saved = await dockpost.mail.saveDraft({ account, draft, message });
      draft = saved.id;
      status = t("compose.saved");
    });
    saving = next.catch(() => {});
    return next;
  }

  let ending: Promise<boolean> | undefined;

  /** The form ends once: whoever closes it while it is being sent, moved or discarded waits for that. False if it failed, which leaves it open. */
  function end(how: () => Promise<void>): Promise<boolean> {
    return (ending ??= how().then(
      () => true,
      (e) => {
        ending = undefined;
        error = errorMessage(e);
        return false;
      },
    ));
  }

  function changed() {
    touched = written = true;
    status = "";
    clearTimeout(timer);
    timer = setTimeout(() => save().catch((e) => (error = errorMessage(e))), 1500);
  }

  /** Adds files to the message, which must be a draft to hold them: dropped ones, or ones the user chooses. */
  async function attach(source: "dialog" | "drop" | File[]) {
    busy = true;
    error = null;
    try {
      await save();
      files = await dockpost.mail.attach({ account: from, draft: draft!, from: source });
      if (files.length) written = true;
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  function dragover(event: DragEvent) {
    if (!bringsFiles(event)) return;
    event.preventDefault();
    dropping = !busy;
    // `dragleave` also fires between the form's own elements; `dragover` repeats while the files are here.
    clearTimeout(dropTimer);
    dropTimer = setTimeout(() => (dropping = false), 500);
  }

  function drop(event: DragEvent) {
    if (!bringsFiles(event)) return;
    event.preventDefault();
    dropping = false;
    const dropped = [...(event.dataTransfer?.files ?? [])];
    if (dropped.length && !busy) void attach(dropped);
  }

  /** A pasted file is attached; where the webview has only its address, nothing is pasted. */
  function paste(event: ClipboardEvent) {
    // Office apps add a picture of what was copied as text.
    const pasted = event.clipboardData?.types.includes("text/html") ? [] : [...(event.clipboardData?.files ?? [])];
    const text = event.clipboardData?.getData("text/uri-list") || event.clipboardData?.getData("text/plain") || "";
    if (!pasted.length && !text.startsWith("file://")) return;
    event.preventDefault();
    if (!pasted.length) error = t("compose.pasteFile");
    else if (!busy) void attach(pasted);
  }

  async function detach(file: DraftFile) {
    touched = written = true;
    try {
      files = await dockpost.mail.detach({ account: from, draft: draft!, file: file.id });
    } catch (e) {
      error = errorMessage(e);
    }
  }

  function chooseTime() {
    later = later ? null : fields(suggestions().find((s) => s.id === "tomorrow")!.at);
  }

  function schedule() {
    const at = new Date(`${later?.date}T${later?.time}`);
    if (at.getTime() > Date.now()) void send(at);
    else error = t("later.past");
  }

  /** Sends the message, after the seconds in which that can be undone, or at `at`. */
  async function send(at?: Date) {
    if (busy) return;
    // Without the quote or the right addressee, it would not be the answer the form promised.
    busy = true;
    await arriving;
    busy = false;
    // Closed meanwhile.
    if (!editor) return;
    const { message: next, invalid } = current();
    if (invalid.length) {
      error = t("compose.invalid", { addresses: invalid.join(", ") });
      return;
    }
    if (!next.to.length && !next.cc?.length && !next.bcc?.length) {
      error = t("compose.noRecipient");
      return;
    }
    // Closed or discarded just before.
    if (ending) return;
    busy = leaving = true;
    const sent = await end(async () => {
      await save();
      const sendAt = (at ?? new Date(Date.now() + UNDO_MS)).toISOString();
      const { id } = await dockpost.mail.send({ account: from, draft: draft!, sendAt });
      onclose({ held: { account: from, id: id!, sendAt: at && sendAt } });
    });
    busy = false;
    if (!sent) [leaving, status] = [false, ""];
  }

  // ponytail: an answer closed before the original came is kept without the quote.
  /** Saves the message as a draft, unless the server has it as it is, and closes the form; false if saving failed, which leaves it open. */
  export const close = (): Promise<boolean> =>
    end(async () => {
      await taking;
      if (resumed && draft && !touched) {
        await dockpost.mail.discardDraft({ account: from, draft, keepOnServer: true });
        return onclose({ unchanged: true });
      }
      if (fresh && !written) return abandon();
      await save();
      onclose({ unplanned: Boolean(planned) });
    });

  /** Closes a form the user added nothing to. */
  async function abandon() {
    clearTimeout(timer);
    await saving;
    if (draft) await dockpost.mail.discardDraft({ account: from, draft });
    onclose({ unchanged: true });
  }

  async function moveAway() {
    if (!move) return;
    busy = true;
    await arriving;
    if (!editor) return;
    await end(async () => {
      await save();
      await move!.to({ kind: "compose", account: from, draft, message: current().message, sendAt: planned });
    });
    busy = false;
  }

  const discard = () =>
    end(async () => {
      await taking;
      clearTimeout(timer);
      if (fresh && !written) return abandon();
      await saving;
      // With what was typed last, which an undo brings back.
      if (!draft || !status) await save();
      onclose({ discarded: { account: from, draft: draft! } });
    });

  /**
   * Saves the message as a draft of `next`, files included, and removes it from the account
   * it was in. An account that cannot take the files leaves the sender as it was.
   */
  async function changeSender(next: string, was: string | undefined) {
    busy = true;
    await saving;
    const before = { account: from, draft, address: was };
    error = null;
    from = next;
    draft = undefined;
    if (signed) sign();
    try {
      await save();
      if (before.draft) {
        try {
          // Even if none show: a draft just opened may not have listed its files yet.
          files = await dockpost.mail.attach({ account: next, draft: draft!, from: { account: before.account, draft: before.draft } });
        } catch (e) {
          const refused = draft!;
          from = before.account;
          draft = before.draft;
          address = before.address;
          if (signed) sign();
          error = errorMessage(e);
          await dockpost.mail.discardDraft({ account: next, draft: refused });
          return;
        }
      }
      if (before.draft) await dockpost.mail.discardDraft({ account: before.account, draft: before.draft });
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  function onkeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void send();
    } else if (event.key === "Escape") {
      event.preventDefault();
      void close();
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && ["z", "y"].includes(event.key.toLowerCase())) {
      // WebKitGTK has no keys for these.
      event.preventDefault();
      document.execCommand(event.key.toLowerCase() === "y" || event.shiftKey ? "redo" : "undo");
    }
  }
</script>

{#if leaving}<p class="leaving muted" role="status">{t("toast.sending")}</p>{/if}
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form class="compose" hidden={leaving} aria-label={t("compose")} onsubmit={(e) => (e.preventDefault(), send())} {onkeydown} ondragover={dragover} ondrop={drop}>
  <label>
    <span>{t("compose.from")}</span>
    <select value={sender} disabled={busy} onchange={(e) => chooseSender(Number(e.currentTarget.value))}>
      {#each senders as { id, email }, i (`${id}\n${email}`)}<option value={i}>{email}</option>{/each}
    </select>
  </label>
  <label for="compose-to">
    <span>{t("compose.to")}</span>
    <!-- Before the field, though shown after it: Tab goes from the address to the subject. -->
    {#each COPIES as field (field)}
      {#if !showing[field]}<button type="button" class="link copy" onclick={(e) => addField(e, field)}>{t(`compose.${field}`)}</button>{/if}
    {/each}
    <AddressInput {dockpost} id="compose-to" label={t("compose.to")} bind:input={toInput} bind:value={to} oninput={changed} />
  </label>
  {#each COPIES as field (field)}
    {#if showing[field]}
      <label for="compose-{field}"><span>{t(`compose.${field}`)}</span><AddressInput {dockpost} id="compose-{field}" label={t(`compose.${field}`)} bind:input={inputs[field]} bind:value={copies[field]} oninput={changed} /></label>
    {/if}
  {/each}
  <label><span>{t("compose.subject")}</span><input bind:value={subject} oninput={changed} /></label>
  <div class="toolbar" role="toolbar" aria-label={t("format")}>
    {#if !plain}
      {#each FORMATS as f (f.id)}
        <button type="button" class={f.id} onmousedown={(e) => e.preventDefault()} onclick={() => format(f.command, "value" in f ? f.value : undefined)} aria-label={t(`format.${f.id}`)} title={t(`format.${f.id}`)}>{f.label}</button>
      {/each}
      <button type="button" onmousedown={(e) => e.preventDefault()} onclick={startLink} title={t("format.link")}>{t("format.link")}</button>
      {#if linking}
        <input class="url" {@attach (input: HTMLInputElement) => input.focus()} bind:value={linking.url} onkeydown={finishLink} onblur={() => (linking = null)} placeholder="https://" aria-label={t("format.linkAddress")} />
      {/if}
    {/if}
    <button type="button" onmousedown={(e) => e.preventDefault()} onclick={openTemplates} aria-haspopup="dialog">{t("templates")}</button>
    <button type="button" aria-pressed={plain} onmousedown={(e) => e.preventDefault()} onclick={() => setPlain(!plain)}>{t("compose.plain")}</button>
    <button type="button" class="attach" disabled={busy} onclick={() => attach("dialog")}><Icon name="paperclip" size={14} />{t("compose.attach")}</button>
  </div>
  <div bind:this={editor} class="editor" contenteditable={plain ? "plaintext-only" : "true"} role="textbox" tabindex="0" aria-multiline="true" aria-label={t("compose.message")} oninput={changed} onpaste={paste}></div>
  {#if quoting}<Placeholder label={t("message.loading")} lines={3} />{/if}
  {#if files.length || takingFiles}
    <ul aria-label={t("attachments")}>
      {#if takingFiles}<li class="taking" role="status">{t("compose.takingFiles")}</li>{/if}
      {#each files as file (file.id)}
        <li>
          <span class="name" title={file.name}>{file.name}</span>
          <span class="muted">{fileSize(file.size)}</span>
          <button type="button" class="link" disabled={busy} onclick={() => detach(file)} aria-label={t("compose.detach", { name: file.name })} title={t("compose.detach", { name: file.name })}>×</button>
        </li>
      {/each}
      {#if files.length}<li class="note muted">{t("compose.filesLocal")}</li>{/if}
    </ul>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if later}
    <div class="later" role="group" aria-labelledby="later-title">
      <strong id="later-title">{t("later")}</strong>
      {#if planned}<p>{t("later.planned", { when: when(planned) })}</p>{/if}
      {#each suggestions() as s (s.id)}
        <Button type="button" disabled={busy} onclick={() => send(s.at)}>{t(`later.${s.id}`, { time: time(s.at) })}</Button>
      {/each}
      <span class="pick">
        <input type="date" bind:value={later.date} aria-label={t("later.date")} />
        <input type="time" bind:value={later.time} aria-label={t("later.time")} />
        <Button type="button" disabled={busy} onclick={schedule}>{t("later.schedule")}</Button>
      </span>
      <p class="muted">{t("later.note")}</p>
    </div>
  {/if}
  {#if dropping}<p class="drop">{t("compose.drop")}</p>{/if}
  <footer>
    <Button variant="primary" type="submit" disabled={busy}>{t("compose.send")}</Button>
    <Button variant="quiet" type="button" disabled={busy} aria-expanded={later !== null} onclick={chooseTime}>{t("later")}</Button>
    <span class="hint muted">{t("compose.hint")}</span>
    <span class="status muted" role="status">{status}</span>
    {#if move}<Button variant="quiet" type="button" disabled={busy} onclick={moveAway}>{move.label}</Button>{/if}
    <Button variant="quiet" type="button" onclick={close}>{t("compose.close")}</Button>
    <Button variant="quiet" type="button" onclick={discard}>{t("compose.discard")}</Button>
  </footer>
</form>

{#if choosing}
  <Templates {dockpost} written={choosing.written} onclose={() => (choosing = null)} onpick={useTemplate} />
{/if}

<style>
  .compose {
    container-type: inline-size;
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .compose[hidden] {
    display: none;
  }
  .leaving {
    margin: auto;
  }
  label {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 20px;
    border-bottom: 1px solid var(--line);
  }
  label span {
    width: 56px;
    color: var(--muted);
  }
  .copy {
    order: 1;
  }
  input,
  select,
  .editor {
    flex: 1;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    outline: none;
  }
  .editor {
    padding: 14px 20px;
    line-height: 1.5;
    overflow-y: auto;
    white-space: pre-wrap;
  }
  .editor :global(blockquote) {
    white-space: normal;
    margin: 0 0 0 4px;
    padding-left: 12px;
    border-left: 3px solid var(--line);
    color: var(--muted);
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 16px;
    border-bottom: 1px solid var(--line);
  }
  .toolbar button {
    min-width: 28px;
    height: 26px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .toolbar button:hover {
    background: var(--hover);
  }
  .toolbar button[aria-pressed="true"] {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .toolbar .bold {
    font-weight: 700;
  }
  .toolbar .italic {
    font-style: italic;
  }
  .toolbar .attach {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    max-height: 30%;
    margin: 0;
    padding: 8px 20px;
    border-top: 1px solid var(--line);
    list-style: none;
    overflow-y: auto;
  }
  li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 280px;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    font-size: 13px;
    white-space: nowrap;
  }
  li.taking {
    color: var(--muted);
    border-style: dashed;
  }
  li.note {
    max-width: none;
    border: 0;
    background: none;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .toolbar .url {
    flex: 1;
    margin-left: 6px;
  }
  .link {
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }
  .later {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    border-top: 1px solid var(--line);
    background: var(--surface);
  }
  .later strong,
  .later p {
    flex-basis: 100%;
    margin: 0;
  }
  .pick {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .pick input {
    flex: none;
    padding: 4px 6px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--paper);
  }
  .drop {
    position: absolute;
    inset: 8px;
    display: grid;
    place-items: center;
    margin: 0;
    border: 2px dashed var(--accent);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--paper) 88%, transparent);
    font-weight: 600;
    pointer-events: none;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 10px 20px;
    border-top: 1px solid var(--line);
    white-space: nowrap;
  }
  .status {
    flex: 1;
  }
  /* The form is a column beside the list or a window of its own; only the wide ones hold the hint. */
  @container (max-width: 760px) {
    .hint {
      display: none;
    }
  }
  .muted {
    color: var(--muted);
    font-size: 12px;
  }
  .error {
    margin: 0;
    padding: 6px 20px;
    color: var(--danger, #c2362f);
  }
</style>
