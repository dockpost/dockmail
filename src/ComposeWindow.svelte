<script lang="ts">
  import { Button } from "@dockpost/components";
  import { type Dockpost, DockpostError } from "@dockpost/sdk";

  import Compose from "./Compose.svelte";
  import type { ComposeWindow } from "./format";
  import { when } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import { type Held, takeBack } from "./later";

  /** A message being written, alone in a window of its own. */
  let { dockpost, writing }: { dockpost: Dockpost; writing: ComposeWindow } = $props();

  let error: string | null = $state(null);

  // svelte-ignore state_referenced_locally
  let current: Pick<ComposeWindow, "account" | "draft" | "message" | "sendAt"> = $state(writing);
  /** The message on its way, while it can still be taken back here. */
  let held: Held | null = $state(null);
  let closing: ReturnType<typeof setTimeout> | undefined;

  // Saved or discarded: the window has done its job. A sent message can be undone for a moment.
  function done(result: { held?: Held }) {
    if (!result.held) return close();
    held = result.held;
    closing = setTimeout(close, 6000);
  }

  async function undo() {
    if (!held) return;
    clearTimeout(closing);
    try {
      current = await takeBack(dockpost, held);
      held = null;
    } catch (e) {
      error = e instanceof DockpostError && e.code === "invalid-params" ? t("toast.tooLate") : errorMessage(e);
    }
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
  {#if held}
    <p class="held" role="status">
      {held.sendAt ? t("toast.later", { when: when(held.sendAt) }) : t("toast.sending")}
      <Button onclick={undo}>{t("toast.undo")}</Button>
    </p>
  {:else}<Compose {dockpost} account={current.account} draft={current.draft} message={current.message} planned={current.sendAt} onclose={done} move={dock} />{/if}
</main>

<style>
  main {
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--paper);
  }
  .held {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: auto;
  }
  .error {
    margin: 0;
    padding: 6px 20px;
    color: #c2362f;
  }
</style>
