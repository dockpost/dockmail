<script lang="ts">
  import type { Dockpost } from "@dockpost/sdk";

  import Compose from "./Compose.svelte";
  import type { ComposeWindow } from "./format";
  import { errorMessage, t } from "./i18n.svelte";

  /** A message being written, alone in a window of its own. */
  let { dockpost, writing }: { dockpost: Dockpost; writing: ComposeWindow } = $props();

  let error: string | null = $state(null);

  let refused: string | null = $state(null);

  // Sent, saved or discarded: the window has done its job. A refusal has to be read first.
  function done(result: { refused?: string }) {
    if (result.refused) refused = result.refused;
    else close();
  }

  const close = () => dockpost.shell.closeWindow().catch((e) => (error = errorMessage(e)));

  const dock = {
    get label() {
      return t("compose.dock");
    },
    to: (back: ComposeWindow) => dockpost.shell.closeWindow(back),
  };
</script>

<main>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if refused}<p class="error" role="alert">{refused}<br />{t("toast.refused")}</p>
  {:else}<Compose {dockpost} account={writing.account} draft={writing.draft} message={writing.message} onclose={done} move={dock} />{/if}
</main>

<style>
  main {
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--paper);
  }
  .error {
    margin: 0;
    padding: 6px 20px;
    color: #c2362f;
  }
</style>
