<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost, Mailbox } from "@dockpost/sdk";

  import Dialog from "./Dialog.svelte";
  import { type FolderSettings, isWithin, tree } from "./folders";
  import { errorMessage, t } from "./i18n.svelte";

  /** Creates a folder inside `folder`, or renames, moves or deletes it. */
  let {
    dockpost,
    account,
    folders,
    settings,
    kind,
    folder,
    onclose,
    ondone,
  }: {
    dockpost: Dockpost;
    account: string;
    folders: Mailbox[];
    settings: FolderSettings;
    kind: "create" | "change" | "delete";
    folder: Mailbox;
    onclose: () => void;
    /** With the folder it is in now, if it is in one. */
    ondone: (done: string, inside: string | null) => void;
  } = $props();

  // Another folder or question is another component.
  // svelte-ignore state_referenced_locally
  let name = $state(kind === "change" ? folder.name : "");
  // A new folder usually goes to the top; inside another one if the user asked from there.
  // svelte-ignore state_referenced_locally
  let parent = $state((kind === "create" ? (folder.role ? null : folder.id) : folder.parent) ?? "");
  let busy = $state(false);
  let error: string | null = $state(null);

  const places = $derived(tree(folders, settings, true).filter((p) => kind === "create" || !isWithin(folders, p.folder.id, folder.id)));
  const trashed = $derived(folders.some((f) => f.role === "trash" && isWithin(folders, folder.id, f.id)));

  async function run(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    try {
      const into = parent || null;
      if (kind === "create") {
        await dockpost.mail.createFolder({ account, name, parent: into });
      } else if (kind === "change") {
        await dockpost.mail.updateFolder({
          account,
          mailbox: folder.id,
          ...(name.trim() !== folder.name && { name }),
          ...(into !== (folder.parent ?? null) && { parent: into }),
        });
      } else {
        await dockpost.mail.removeFolder({ account, mailbox: folder.id });
      }
      ondone(t(kind === "delete" && trashed ? "folder.done.gone" : `folder.done.${kind}`, { name: name.trim() || folder.name }), kind === "delete" ? null : into);
    } catch (e) {
      error = errorMessage(e);
      busy = false;
    }
  }
</script>

<Dialog title={t(`folder.${kind}`, { name: folder.name })} {onclose}>
  <form onsubmit={run}>
    {#if kind === "delete"}
      <p>{t(trashed ? "folder.deleteForGood" : "folder.deleteToTrash", { name: folder.name })}</p>
    {:else}
      <label class="field">{t("folder.name")}<input bind:value={name} required maxlength="200" {@attach (input: HTMLInputElement) => input.select()} /></label>
      <label class="field">
        {t("folder.inside")}
        <select bind:value={parent}>
          <option value="">{t("folder.top")}</option>
          {#each places as place (place.folder.id)}
            <option value={place.folder.id}>{"\u00a0\u00a0".repeat(place.depth)}{place.folder.name}</option>
          {/each}
        </select>
      </label>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="answers">
      <Button type="button" onclick={onclose}>{t("remove.cancel")}</Button>
      <Button variant="primary" type="submit" disabled={busy}>{t(kind === "create" ? "folder.confirm.create" : kind === "change" ? "folder.confirm.change" : trashed ? "remove.confirm" : "message.delete")}</Button>
    </div>
  </form>
</Dialog>
