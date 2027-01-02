<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, Recipients, RenderedMessage } from "@dockpost/sdk";

  import Addressees from "./Addressees.svelte";
  import Body from "./Body.svelte";
  import { type Asked, type MessageWindow, sender, senderAddress, when } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import { printMessage } from "./print";

  /** One message, alone in a window of its own. */
  let { dockpost, message }: { dockpost: Dockpost; message: MessageWindow } = $props();

  let rendered: RenderedMessage | null = $state(null);
  let recipients: Recipients | null = $state(null);
  let error: string | null = $state(null);
  const ref = $derived({ account: message.account, email: message.email });

  /** Without an answer, such as offline, the header shows what the window was opened with. */
  const loadRecipients = () =>
    dockpost.mail
      .recipients(ref)
      .then((known) => (recipients = known))
      .catch(() => {});

  const print = () => printMessage(dockpost, ref, message, recipients, rendered).catch((e) => (error = errorMessage(e)));

  /** The main window has the form, the folders and Undo, so this one hands over and closes. */
  function ask(what: Asked["what"]) {
    if (!message.whole) return;
    const asked: Asked = { kind: "asked", what, account: message.account, email: message.whole };
    dockpost.shell.closeWindow($state.snapshot(asked)).catch((e) => (error = errorMessage(e)));
  }

  void loadRecipients();
</script>

<article aria-label={t("message")}>
  <header>
    <h1>{message.subject || t("noSubject")}</h1>
    <p class="muted">{sender(message)}{senderAddress(message) && ` <${senderAddress(message)}>`} · {when(message.receivedAt)}</p>
    <Addressees to={recipients?.to ?? message.to ?? []} cc={recipients?.cc} />
    <div class="tools">
      {#if message.whole}
        <Button variant="quiet" onclick={() => ask("reply")}>{t("message.reply")}</Button>
        <Button variant="quiet" onclick={() => ask("all")}>{t("message.replyAll")}</Button>
        <Button variant="quiet" onclick={() => ask("forward")}>{t("message.forward")}</Button>
        <Button variant="quiet" onclick={() => ask("delete")}>{t("message.delete")}</Button>
      {/if}
      <Button variant="quiet" onclick={print}>{t("message.print")}</Button>
    </div>
  </header>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <Body {dockpost} {ref} from={message.from[0]?.email ?? ""} attached={message.whole?.hasAttachment} bind:rendered />
</article>

<style>
  article {
    height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    padding: 16px 20px 8px;
    border-bottom: 1px solid var(--line);
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 6px 0 0 -8px;
  }
  h1 {
    margin: 0 0 4px;
    font-size: 17px;
  }
  .muted {
    margin: 0;
    color: var(--muted);
  }
  .error {
    color: var(--danger, #c2362f);
    margin: 8px 20px;
  }
</style>
