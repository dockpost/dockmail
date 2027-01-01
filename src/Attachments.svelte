<script lang="ts">
  import type { Attachment, Dockpost, EmailRef } from "@dockpost/sdk";

  import { fileSize } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";

  /** A message's attachments; one click opens one, or saves it if it could run something. */
  let { dockpost, ref, expected = false }: { dockpost: Dockpost; ref: EmailRef; /** The list says there are some: they get their place before they are known. */ expected?: boolean } = $props();

  let attachments: Attachment[] = $state([]);
  let status: string | null = $state(null);
  let listed = $state(false);

  $effect(() => {
    const shown = ref;
    attachments = [];
    status = null;
    listed = false;
    dockpost.mail
      .attachments(shown)
      .then((list) => {
        if (shown === ref) attachments = list.filter((a) => !a.embedded);
      })
      .catch((e) => (status = errorMessage(e)))
      .finally(() => shown === ref && (listed = true));
  });

  async function open(attachment: Attachment) {
    status = t("attachments.opening", { name: attachment.name ?? t("attachments.unnamed") });
    try {
      await dockpost.mail.openAttachment(ref, attachment.id);
      status = null;
    } catch (e) {
      status = errorMessage(e);
    }
  }

  async function save(attachment: Attachment) {
    status = t("attachments.saving", { name: attachment.name ?? t("attachments.unnamed") });
    try {
      const { name } = await dockpost.mail.saveAttachment(ref, attachment.id);
      status = t("attachments.saved", { name });
    } catch (e) {
      status = errorMessage(e);
    }
  }
</script>

{#if attachments.length || status || (expected && !listed)}
  <section aria-label={t("attachments")}>
    {#if expected && !listed}<span class="file wait" aria-hidden="true">&nbsp;</span>{/if}
    {#each attachments as attachment (attachment.id)}
      {@const name = attachment.name ?? t("attachments.unnamed")}
      <span class="file">
        <button title={t(attachment.opens ? "attachments.open" : "attachments.save", { name })} onclick={() => (attachment.opens ? open : save)(attachment)}>
          <Icon name={attachment.opens ? "paperclip" : "download"} size={14} />
          <span class="name">{name}</span>
          <span class="size">{fileSize(attachment.size)}</span>
        </button>
        {#if attachment.opens}
          <button aria-label={t("attachments.save", { name })} title={t("attachments.save", { name })} onclick={() => save(attachment)}><Icon name="download" size={14} /></button>
        {/if}
      </span>
    {/each}
    {#if status}<p role="status">{status}</p>{/if}
  </section>
{/if}

<style>
  section {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 20px;
    border-bottom: 1px solid var(--line);
  }
  .file {
    display: inline-flex;
    max-width: 280px;
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
  }
  .wait {
    width: 160px;
    border-style: dashed;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 4px 10px;
    border: 0;
    background: var(--surface);
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  button + button {
    flex: none;
    border-left: 1px solid var(--line);
  }
  button:hover {
    background: var(--hover);
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .size,
  p {
    color: var(--muted);
  }
  p {
    margin: 0;
    font-size: 13px;
  }
</style>
