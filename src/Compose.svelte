<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Account, DraftFile, EmailRef, OutgoingMessage, Dockpost } from "@dockpost/sdk";
  import { onMount, tick } from "svelte";

  import { formatRecipients, parseRecipients } from "./addresses";
  import { fromText, toText } from "./richtext";
  import { type ComposeWindow, fileSize } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";

  let {
    dockpost,
    account,
    draft = $bindable(),
    message,
    forwarding,
    onclose,
    move,
  }: {
    dockpost: Dockpost;
    account: string;
    draft?: string;
    message: OutgoingMessage;
    /** The email being forwarded, whose attachments go along. */
    forwarding?: EmailRef;
    /** `refused` says why the server took no message; it then waits in the outbox. */
    onclose: (result: { sent?: boolean; queued?: boolean; discarded?: boolean; refused?: string }) => void;
    /** Moves the message to another window, after saving it: a label, and where it goes. */
    move?: { label: string; to: (state: ComposeWindow) => Promise<void> };
  } = $props();

  /** The account the message is sent from; switching moves the draft. */
  // svelte-ignore state_referenced_locally
  let from = $state(account);
  let accounts: Account[] = $state([]);
  onMount(() => {
    dockpost.mail
      .accounts()
      .then((list) => (accounts = list))
      .catch((e) => (error = errorMessage(e)));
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
    if (forwarding) taking = takeFiles(forwarding);
  });

  /** Settles once a forwarded email's attachments are in the draft. */
  let taking: Promise<void> | undefined;

  async function takeFiles(email: EmailRef) {
    busy = true;
    try {
      if (!(await dockpost.mail.attachments(email)).length) return;
      status = t("compose.takingFiles");
      await save();
      files = await dockpost.mail.attach({ account: from, draft: draft!, from: email });
    } catch (e) {
      status = "";
      error = t("compose.filesMissing", { reason: errorMessage(e) });
    } finally {
      busy = false;
    }
  }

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

  async function addCc(click: MouseEvent) {
    // The button sits in the label of "To", which would take the focus.
    click.preventDefault();
    showCc = true;
    await tick();
    ccInput?.focus();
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
  // svelte-ignore state_referenced_locally
  let cc = $state(formatRecipients(message.cc));
  // svelte-ignore state_referenced_locally
  let showCc = $state(Boolean(message.cc?.length));
  let toInput: HTMLInputElement | undefined = $state();
  let ccInput: HTMLInputElement | undefined = $state();
  // svelte-ignore state_referenced_locally
  let subject = $state(message.subject);
  let editor: HTMLDivElement | undefined = $state();
  /** The selection a link is being added to, while its address is typed. */
  let linking: { range: Range; url: string } | null = $state(null);
  let files: DraftFile[] = $state([]);
  let status = $state("");
  let error: string | null = $state(null);
  let busy = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;


  function current(): { message: OutgoingMessage; invalid: string[] } {
    const toList = parseRecipients(to);
    const ccList = parseRecipients(cc);
    return {
      message: {
        to: toList.recipients,
        cc: ccList.recipients,
        subject,
        text: editor ? toText(editor.innerHTML) : message.text,
        html: editor?.textContent?.trim() ? editor.innerHTML : null,
        replyToEmail: message.replyToEmail ?? null,
      },
      invalid: [...toList.invalid, ...ccList.invalid],
    };
  }

  async function save() {
    clearTimeout(timer);
    const saved = await dockpost.mail.saveDraft({ account: from, draft, message: current().message });
    draft = saved.id;
    status = t("compose.saved");
  }

  function changed() {
    status = "";
    clearTimeout(timer);
    timer = setTimeout(() => save().catch((e) => (error = errorMessage(e))), 1500);
  }

  /** Lets the user choose files for the message, which must be a draft to hold them. */
  async function attach() {
    busy = true;
    error = null;
    try {
      await save();
      files = await dockpost.mail.attach({ account: from, draft: draft!, from: "dialog" });
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  async function detach(file: DraftFile) {
    try {
      files = await dockpost.mail.detach({ account: from, draft: draft!, file: file.id });
    } catch (e) {
      error = errorMessage(e);
    }
  }

  async function send() {
    if (busy) return;
    const { message: next, invalid } = current();
    if (invalid.length) {
      error = t("compose.invalid", { addresses: invalid.join(", ") });
      return;
    }
    if (!next.to.length && !next.cc?.length) {
      error = t("compose.noRecipient");
      return;
    }
    busy = true;
    try {
      await save();
      if (files.length) status = t("compose.sending");
      const { queued } = await dockpost.mail.send({ account: from, draft: draft! });
      onclose({ sent: true, queued });
    } catch (e) {
      const drafts = await dockpost.mail.drafts(from).catch(() => null);
      if (draft && drafts && !drafts.some((d) => d.id === draft)) return onclose({ refused: errorMessage(e) });
      status = "";
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  /** Saves the message as a draft and closes the form; false if saving failed, which leaves it open. */
  export async function close(): Promise<boolean> {
    await taking;
    try {
      await save();
      onclose({});
      return true;
    } catch (e) {
      error = errorMessage(e);
      return false;
    }
  }

  async function moveAway() {
    if (!move) return;
    busy = true;
    try {
      await save();
      await move.to({ kind: "compose", account: from, draft, message: current().message });
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  async function discard() {
    await taking;
    clearTimeout(timer);
    try {
      if (draft) await dockpost.mail.discardDraft({ account: from, draft });
      onclose({ discarded: true });
    } catch (e) {
      error = errorMessage(e);
    }
  }

  /**
   * Saves the message as a draft of `next`, files included, and removes it from the account
   * it was in. An account that cannot take the files leaves the sender as it was.
   */
  async function changeSender(next: string) {
    const before = { account: from, draft };
    busy = true;
    error = null;
    from = next;
    draft = undefined;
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
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form class="compose" aria-label={t("compose")} onsubmit={(e) => (e.preventDefault(), send())} {onkeydown}>
  <label>
    <span>{t("compose.from")}</span>
    <select value={from} disabled={busy} onchange={(e) => changeSender(e.currentTarget.value)}>
      {#each accounts as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
    </select>
  </label>
  <label for="compose-to">
    <span>{t("compose.to")}</span>
    <!-- Before the field, though shown after it: Tab goes from the address to the subject. -->
    {#if !showCc}<button type="button" class="link cc" onclick={addCc}>{t("compose.cc")}</button>{/if}
    <input id="compose-to" bind:this={toInput} bind:value={to} oninput={changed} autocomplete="off" />
  </label>
  {#if showCc}
    <label><span>{t("compose.cc")}</span><input bind:this={ccInput} bind:value={cc} oninput={changed} autocomplete="off" /></label>
  {/if}
  <label><span>{t("compose.subject")}</span><input bind:value={subject} oninput={changed} /></label>
  <div class="toolbar" role="toolbar" aria-label={t("format")}>
    {#each FORMATS as f (f.id)}
      <button type="button" class={f.id} onmousedown={(e) => e.preventDefault()} onclick={() => format(f.command, "value" in f ? f.value : undefined)} aria-label={t(`format.${f.id}`)} title={t(`format.${f.id}`)}>{f.label}</button>
    {/each}
    <button type="button" onmousedown={(e) => e.preventDefault()} onclick={startLink} title={t("format.link")}>{t("format.link")}</button>
    {#if linking}
      <input class="url" {@attach (input: HTMLInputElement) => input.focus()} bind:value={linking.url} onkeydown={finishLink} onblur={() => (linking = null)} placeholder="https://" aria-label={t("format.linkAddress")} />
    {/if}
    <button type="button" class="attach" disabled={busy} onclick={attach}><Icon name="paperclip" size={14} />{t("compose.attach")}</button>
  </div>
  <div bind:this={editor} class="editor" contenteditable="true" role="textbox" tabindex="0" aria-multiline="true" aria-label={t("compose.message")} oninput={changed}></div>
  {#if files.length}
    <ul aria-label={t("attachments")}>
      {#each files as file (file.id)}
        <li>
          <span class="name" title={file.name}>{file.name}</span>
          <span class="muted">{fileSize(file.size)}</span>
          <button type="button" class="link" disabled={busy} onclick={() => detach(file)} aria-label={t("compose.detach", { name: file.name })} title={t("compose.detach", { name: file.name })}>×</button>
        </li>
      {/each}
      <li class="note muted">{t("compose.filesLocal")}</li>
    </ul>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <footer>
    <Button variant="primary" type="submit" disabled={busy}>{t("compose.send")}</Button>
    <span class="muted">{t("compose.hint")}</span>
    <span class="status muted" role="status">{status}</span>
    {#if move}<Button variant="quiet" type="button" disabled={busy} onclick={moveAway}>{move.label}</Button>{/if}
    <Button variant="quiet" type="button" onclick={close}>{t("compose.close")}</Button>
    <Button variant="quiet" type="button" onclick={discard}>{t("compose.discard")}</Button>
  </footer>
</form>

<style>
  .compose {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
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
  .cc {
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
  footer {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 20px;
    border-top: 1px solid var(--line);
  }
  .status {
    flex: 1;
  }
  .muted {
    color: var(--muted);
    font-size: 12px;
  }
  .error {
    margin: 0;
    padding: 6px 20px;
    color: #c2362f;
  }
</style>
