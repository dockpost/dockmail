<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, EmailRef, OutgoingMessage, UnsubscribeWay } from "@dockpost/sdk";

  import { errorMessage, t } from "./i18n.svelte";

  /** Offers to leave the mailing list a message came from; nothing shows if there is no way to. */
  let {
    dockpost,
    ref,
    from,
    ondone,
    onmessage,
  }: { dockpost: Dockpost; ref: EmailRef; from: string; ondone: () => void; onmessage: (message: OutgoingMessage) => void } = $props();

  let way: UnsubscribeWay | null = $state(null);
  let asking = $state(false);
  let busy = $state(false);
  let error: string | null = $state(null);

  // Without an answer, such as offline, there is nothing to offer. Another message is another component.
  // svelte-ignore state_referenced_locally
  dockpost.mail.canUnsubscribe(ref).then(
    (found) => (way = found),
    () => {},
  );

  async function leave() {
    busy = true;
    error = null;
    try {
      const message = await dockpost.mail.unsubscribe(ref);
      asking = false;
      if (message) onmessage(message);
      else if (way?.how === "one-click") {
        way = null;
        ondone();
      }
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if way}
  <button class="link" onclick={() => (asking = true)}>{t("unsubscribe")}</button>
  {#if asking}
    <dialog aria-labelledby="unsubscribe-title" {@attach (dialog: HTMLDialogElement) => dialog.showModal()} onclose={() => (asking = false)}>
      <h2 id="unsubscribe-title">{t("unsubscribe.title", { sender: from })}</h2>
      <p>{t(`unsubscribe.${way.how}`, { target: way.target })}</p>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="answers">
        <Button onclick={() => (asking = false)}>{t("remove.cancel")}</Button>
        <Button variant="primary" disabled={busy} onclick={leave}>{t(way.how === "one-click" ? "unsubscribe" : `unsubscribe.${way.how}.confirm`)}</Button>
      </div>
    </dialog>
  {/if}
{/if}

<style>
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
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
  .error {
    color: var(--danger, #c2362f);
  }
</style>
