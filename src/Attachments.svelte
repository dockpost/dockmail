<script lang="ts">
  import type { Attachment, Dockpost, EmailRef } from "@dockpost/sdk";

  import { fileSize } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";

  /** A message's attachments; one click saves one to the downloads folder. */
  let { dockpost, ref }: { dockpost: Dockpost; ref: EmailRef } = $props();

  let attachments: Attachment[] = $state([]);
  let status: string | null = $state(null);

  $effect(() => {
    const shown = ref;
    attachments = [];
    status = null;
    dockpost.mail
      .attachments(shown)
      .then((list) => {
        if (shown === ref) attachments = list.filter((a) => !a.embedded);
      })
      .catch((e) => (status = errorMessage(e)));
  });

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

{#if attachments.length || status}
  <section aria-label={t("attachments")}>
    {#each attachments as attachment (attachment.id)}
      {@const name = attachment.name ?? t("attachments.unnamed")}
      <button title={t("attachments.save", { name })} onclick={() => save(attachment)}>
        <Icon name="paperclip" size={14} />
        <span class="name">{name}</span>
        <span class="size">{fileSize(attachment.size)}</span>
      </button>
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
  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 280px;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--muted);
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
