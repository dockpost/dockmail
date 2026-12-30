<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, Recipients, RenderedMessage } from "@dockpost/sdk";

  import Addressees from "./Addressees.svelte";
  import Attachments from "./Attachments.svelte";
  import { type MessageWindow, sender, senderAddress, when } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Placeholder from "./Placeholder.svelte";
  import { printMessage } from "./print";

  /** One message, alone in a window of its own. */
  let { dockpost, message }: { dockpost: Dockpost; message: MessageWindow } = $props();

  let rendered: RenderedMessage | null = $state(null);
  let recipients: Recipients | null = $state(null);
  let error: string | null = $state(null);
  const ref = $derived({ account: message.account, email: message.email });

  async function load(loadRemote = false) {
    try {
      rendered = await dockpost.mail.message(ref, { loadRemote });
      error = rendered ? null : t("message.gone");
    } catch (e) {
      error = errorMessage(e);
    }
  }

  async function trustSender() {
    try {
      await dockpost.mail.allowRemoteContent(ref);
      await load();
    } catch (e) {
      error = errorMessage(e);
    }
  }

  /** Without an answer, such as offline, the header shows what the window was opened with. */
  const loadRecipients = () =>
    dockpost.mail
      .recipients(ref)
      .then((known) => (recipients = known))
      .catch(() => {});

  const print = () => printMessage(dockpost, ref, message, recipients, rendered).catch((e) => (error = errorMessage(e)));

  void load();
  void loadRecipients();
</script>

<article aria-label={t("message")}>
  <header>
    <span class="tools"><Button variant="quiet" onclick={print}>{t("message.print")}</Button></span>
    <h1>{message.subject || t("noSubject")}</h1>
    <p class="muted">{sender(message)}{senderAddress(message) && ` <${senderAddress(message)}>`} · {when(message.receivedAt)}</p>
    <Addressees to={recipients?.to ?? message.to ?? []} cc={recipients?.cc} />
  </header>
  <Attachments {dockpost} {ref} />
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if rendered?.remoteBlocked}
    <p class="banner">
      {t("message.remoteBlocked")}
      <Button onclick={() => load(true)}>{t("message.loadOnce")}</Button>
      <Button onclick={trustSender}>{t("message.alwaysLoad", { sender: message.from[0]?.email ?? "" })}</Button>
    </p>
  {/if}
  {#if rendered}
    <iframe src={rendered.url} title={t("message.body")} sandbox="" referrerpolicy="no-referrer"></iframe>
  {:else if !error}
    <Placeholder label={t("message.loading")} lines={7} />
  {/if}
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
    float: right;
  }
  h1 {
    margin: 0 0 4px;
    font-size: 17px;
  }
  .muted {
    margin: 0;
    color: var(--muted);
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
  .error {
    color: #c2362f;
    margin: 8px 20px;
  }
  iframe {
    flex: 1;
    width: 100%;
    border: 0;
    background: #fff;
  }
</style>
