<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, EmailRef, RenderedMessage } from "@dockpost/sdk";
  import { untrack } from "svelte";

  import Attachments from "./Attachments.svelte";
  import { errorMessage, t } from "./i18n.svelte";
  import InvitationCard from "./InvitationCard.svelte";
  import Placeholder from "./Placeholder.svelte";
  import { theme } from "./theme.svelte";

  /** A message's attachments and text, loaded when it is drawn; `from` is its sender's address. */
  let { dockpost, ref, from, attached = false, rendered = $bindable(null) }: { dockpost: Dockpost; ref: EmailRef; from: string; attached?: boolean; rendered?: RenderedMessage | null } = $props();

  let error: string | null = $state(null);

  let loadRemote = false;

  async function load() {
    try {
      rendered = await dockpost.mail.message(ref, { loadRemote, dark: theme.dark });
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

  // Anew when the theme changes: the page has its colours from the core.
  $effect(() => {
    void theme.dark;
    untrack(() => void load());
  });
</script>

<InvitationCard {dockpost} {ref} />
<Attachments {dockpost} {ref} expected={attached} />
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if rendered?.remoteBlocked}
  <p class="banner">
    {t("message.remoteBlocked")}
    <Button onclick={() => ((loadRemote = true), load())}>{t("message.loadOnce")}</Button>
    <Button onclick={trustSender}>{t("message.alwaysLoad", { sender: from })}</Button>
  </p>
{/if}
{#if rendered}
  <iframe src={rendered.url} title={t("message.body")} sandbox="" referrerpolicy="no-referrer"></iframe>
{:else if !error}
  <Placeholder label={t("message.loading")} lines={7} />
{/if}

<style>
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
    color: var(--danger, #c2362f);
    margin: 8px 20px;
  }
  iframe {
    flex: 1;
    width: 100%;
    border: 0;
    background: var(--paper);
  }
</style>
