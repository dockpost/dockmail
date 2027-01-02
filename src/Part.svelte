<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, Recipients } from "@dockpost/sdk";
  import { untrack } from "svelte";

  import Addressees from "./Addressees.svelte";
  import Body from "./Body.svelte";
  import { sender, senderAddress, when } from "./format";
  import { t } from "./i18n.svelte";
  import { idOf, type Mail } from "./joined";

  /** One more message of the open conversation: a line, or the whole message once unfolded. */
  let {
    dockpost,
    email,
    place,
    open,
    ontoggle,
    onreply,
    onmenu,
  }: {
    dockpost: Dockpost;
    email: Mail;
    /** The folder it is in, if that is not the open one. */
    place?: string;
    open: boolean;
    ontoggle: () => void;
    onreply: () => void;
    onmenu: (event: MouseEvent) => void;
  } = $props();

  // The list hands over new objects with each sync; the message stays the same.
  const ref = untrack(() => ({ account: email.account, email: idOf(email) }));
  let recipients: Recipients | null = $state(null);

  $effect(() => {
    // Without an answer, such as offline, it shows what the list knows.
    if (open)
      dockpost.mail
        .recipients(ref)
        .then((known) => (recipients = known))
        .catch(() => {});
  });
</script>

<section id="part-{email.id}" class:open aria-label={sender(email)}>
  <div class="head">
    <button class="line" class:unread={!email.flags.seen} aria-expanded={open} onclick={ontoggle} oncontextmenu={onmenu}>
      <span class="from">{sender(email)}</span>
      <span class="preview">{open ? senderAddress(email) : email.preview}</span>
      {#if place}<span class="place">{place}</span>{/if}
      <time>{when(email.receivedAt)}</time>
    </button>
    {#if open}
      <Button variant="quiet" onclick={onreply}>{t("message.reply")}</Button>
      <Button variant="quiet" onclick={onmenu} aria-haspopup="menu">{t("message.more")}</Button>
    {/if}
  </div>
  {#if open}
    <div class="to"><Addressees to={recipients?.to ?? email.to} cc={recipients?.cc} /></div>
    <Body {dockpost} {ref} from={email.from[0]?.email ?? ""} attached={email.hasAttachment} />
  {/if}
</section>

<style>
  section {
    flex: none;
    display: flex;
    flex-direction: column;
    border-bottom: 1px solid var(--line);
  }
  /* A message's page cannot tell how high it is, so each one scrolls in a frame of its own. */
  section.open {
    min-height: 45vh;
    /* Clear of the subject and the buttons, which stay on top. */
    scroll-margin-top: 110px;
  }
  .head {
    display: flex;
    align-items: center;
    padding-right: 12px;
  }
  .line {
    all: unset;
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 10px 8px 10px 20px;
    cursor: pointer;
  }
  .line:hover {
    background: var(--hover);
  }
  .line:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .from {
    flex: none;
    max-width: 40%;
  }
  .unread .from {
    font-weight: 700;
  }
  .preview {
    flex: 1;
  }
  .from,
  .preview {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .preview,
  .place,
  time {
    color: var(--muted);
    font-size: 12px;
  }
  .place,
  time {
    flex: none;
  }
  .to {
    padding: 0 20px 8px;
  }
</style>
