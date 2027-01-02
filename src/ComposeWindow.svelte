<script lang="ts">
  import { Button } from "@dockpost/components";
  import { type Dockpost, DockpostError } from "@dockpost/sdk";

  import Compose from "./Compose.svelte";
  import type { ComposeWindow } from "./format";
  import { when } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import { findDraft, type Held, takeBack } from "./later";

  /** A message being written, alone in a window of its own. */
  let { dockpost, writing }: { dockpost: Dockpost; writing: ComposeWindow } = $props();

  let error: string | null = $state(null);

  // svelte-ignore state_referenced_locally
  let current: Pick<ComposeWindow, "account" | "draft" | "message" | "sendAt"> = $state(writing);
  /** What just happened to the message, while it can still be undone here. */
  let ending: { text: string; back: () => Promise<typeof current> } | null = $state(null);
  let closing: ReturnType<typeof setTimeout> | undefined;

  // Saved: the window has done its job. Sending and discarding can be undone for a moment.
  function done({ held, discarded }: { held?: Held; discarded?: { account: string; draft: string } }) {
    if (held) {
      ending = { text: held.sendAt ? t("toast.later", { when: when(held.sendAt) }) : t("toast.sending"), back: () => takeBack(dockpost, held) };
      closing = setTimeout(close, 6000);
    } else if (discarded) {
      ending = { text: t("toast.discarded"), back: () => findDraft(dockpost, discarded.account, discarded.draft) };
      closing = setTimeout(() => dockpost.mail.discardDraft(discarded).then(close, (e) => (error = errorMessage(e))), 6000);
    } else close();
  }

  async function undo() {
    if (!ending) return;
    clearTimeout(closing);
    try {
      current = await ending.back();
      ending = null;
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
  {#if ending}
    <p class="held" role="status">
      {ending.text}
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
    color: var(--danger, #c2362f);
  }
</style>
