<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Dockpost } from "@dockpost/sdk";
  import { onMount } from "svelte";

  import Dialog from "./Dialog.svelte";
  import { errorMessage, t } from "./i18n.svelte";
  import { changeTemplates, named, readTemplates, type Template } from "./templates";

  /** The user's templates: puts one into the message, or keeps the message's text as a new one. */
  let {
    dockpost,
    written,
    onclose,
    onpick,
  }: {
    dockpost: Dockpost;
    /** What the message could become; without text there is nothing to keep. */
    written: Omit<Template, "name"> | null;
    onclose: () => void;
    onpick: (template: Template) => void;
  } = $props();

  let templates: Template[] | null = $state(null);
  // svelte-ignore state_referenced_locally
  let name = $state(written?.subject ?? "");
  let renaming: { from: string; to: string } | null = $state(null);
  /** The one deleted last, for as long as the dialog is open. */
  let gone: Template | null = $state(null);
  let error: string | null = $state(null);

  onMount(() => {
    readTemplates(dockpost)
      .then((list) => (templates = list))
      .catch((e) => (error = errorMessage(e)));
  });

  async function change(how: (templates: Template[]) => Template[]): Promise<boolean> {
    error = null;
    try {
      templates = await changeTemplates(dockpost, how);
      return true;
    } catch (e) {
      error = errorMessage(e);
      return false;
    }
  }

  /** Whether a template can have this name; says why not. */
  function free(wanted: string, except?: string): boolean {
    const taken = named(templates ?? [], wanted);
    error = !wanted.trim() ? t("templates.noName") : taken && taken.name !== except ? t("templates.taken", { name: taken.name }) : null;
    return error === null;
  }

  async function keep(event: SubmitEvent) {
    event.preventDefault();
    if (!written || !free(name)) return;
    const added = { ...written, name: name.trim() };
    if (await change((all) => [...all, added])) onclose();
  }

  async function rename(event: SubmitEvent) {
    event.preventDefault();
    if (!renaming || !free(renaming.to, renaming.from)) return;
    const { from, to } = renaming;
    if (await change((all) => all.map((one) => (one.name === from ? { ...one, name: to.trim() } : one)))) renaming = null;
  }

  async function remove(template: Template) {
    if (await change((all) => all.filter((one) => one.name !== template.name))) gone = template;
  }

  async function back() {
    const template = $state.snapshot(gone);
    if (template && free(template.name) && (await change((all) => [...all, template]))) gone = null;
  }
</script>

<Dialog title={t("templates")} {onclose}>
  {#if templates?.length}
    <ul>
      {#each templates as template (template.name)}
        <li>
          {#if renaming?.from === template.name}
            <form onsubmit={rename}>
              <input bind:value={renaming.to} aria-label={t("templates.name")} {@attach (input: HTMLInputElement) => input.select()} />
              <Button type="submit">{t("templates.rename")}</Button>
            </form>
          {:else}
            <button class="pick" title={t("templates.insert")} onclick={() => onpick($state.snapshot(template))}>{template.name}</button>
            <Button variant="quiet" aria-label={t("templates.renameOne", { name: template.name })} onclick={() => (renaming = { from: template.name, to: template.name })}>{t("templates.rename")}</Button>
            <Button variant="quiet" aria-label={t("templates.deleteOne", { name: template.name })} onclick={() => remove(template)}>{t("templates.delete")}</Button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if templates}
    <p class="muted">{t("templates.none")}</p>
  {/if}
  {#if gone}
    <p role="status">{t("templates.deleted", { name: gone.name })} <Button onclick={back}>{t("toast.undo")}</Button></p>
  {/if}
  {#if written}
    <form class="keep" onsubmit={keep}>
      <label class="field">{t("templates.saveAs")}<input bind:value={name} placeholder={t("templates.name")} /></label>
      <Button type="submit">{t("templates.save")}</Button>
    </form>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div class="answers"><Button onclick={onclose}>{t("compose.close")}</Button></div>
</Dialog>

<style>
  ul {
    list-style: none;
    margin: 0 0 16px;
    padding: 0;
    max-height: 45vh;
    overflow-y: auto;
  }
  li,
  li form,
  .keep {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  li form,
  .keep :global(.field) {
    flex: 1;
  }
  .keep {
    align-items: end;
    border-top: 1px solid var(--line);
    padding-top: 14px;
  }
  .keep :global(.field) {
    margin: 0;
  }
  li input,
  .pick {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: start;
  }
  li input {
    border-color: var(--line);
  }
  .pick {
    cursor: pointer;
  }
  .pick:hover,
  .pick:focus-visible {
    background: var(--surface);
  }
</style>
