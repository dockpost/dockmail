<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, EmailRef } from "@dockpost/sdk";

  import Dialog from "./Dialog.svelte";
  import { errorMessage, t } from "./i18n.svelte";
  import Placeholder from "./Placeholder.svelte";

  /** A message as it was sent, with all its headers. */
  let { dockpost, ref, onclose, onsave }: { dockpost: Dockpost; ref: EmailRef; onclose: () => void; onsave: () => void } = $props();

  let error: string | null = $state(null);
  let source: { text: string; complete: boolean } | null = $state(null);

  // svelte-ignore state_referenced_locally
  dockpost.mail.source(ref).then(
    (found) => (found ? (source = found) : (error = t("message.gone"))),
    (e) => (error = errorMessage(e)),
  );
</script>

<Dialog title={t("message.source")} {onclose} wide>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if source}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex: it scrolls, also without a mouse. -->
    <pre tabindex="0">{source.text}</pre>
    {#if !source.complete}<p class="muted">{t("source.start")}</p>{/if}
  {:else}
    <Placeholder label={t("message.loading")} lines={10} />
  {/if}
  <div class="answers">
    <Button onclick={onsave}>{t("message.saveFile")}</Button>
    <Button variant="primary" onclick={onclose}>{t("compose.close")}</Button>
  </div>
</Dialog>

<style>
  pre {
    box-sizing: border-box;
    max-height: 60vh;
    margin: 0;
    padding: 12px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface);
    font-size: 12px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
