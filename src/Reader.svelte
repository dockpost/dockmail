<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, Recipients, RenderedMessage } from "@dockpost/sdk";

  import Addressees from "./Addressees.svelte";
  import Body from "./Body.svelte";
  import { type MessageWindow, sender, senderAddress, when } from "./format";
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

  void loadRecipients();
</script>

<article aria-label={t("message")}>
  <header>
    <span class="tools"><Button variant="quiet" onclick={print}>{t("message.print")}</Button></span>
    <h1>{message.subject || t("noSubject")}</h1>
    <p class="muted">{sender(message)}{senderAddress(message) && ` <${senderAddress(message)}>`} · {when(message.receivedAt)}</p>
    <Addressees to={recipients?.to ?? message.to ?? []} cc={recipients?.cc} />
  </header>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <Body {dockpost} {ref} from={message.from[0]?.email ?? ""} bind:rendered />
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
  .error {
    color: #c2362f;
    margin: 8px 20px;
  }
</style>
