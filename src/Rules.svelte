<script lang="ts">
  import { Button } from "@dockpost/components";
  import { type Account, type Dockpost, DockpostError, type Mailbox, type Rule } from "@dockpost/sdk";

  import Dialog from "./Dialog.svelte";
  import { NO_SETTINGS, tree } from "./folders";
  import { errorMessage, t } from "./i18n.svelte";
  import Placeholder from "./Placeholder.svelte";
  import { applyTo, does, EMPTY, looksFor, texts } from "./rules";

  /** An account's rules for incoming mail; with `from`, a new one for that sender. */
  let {
    dockpost,
    account,
    folders,
    from,
    onclose,
    onchanged,
  }: {
    dockpost: Dockpost;
    account: Account;
    folders: Mailbox[];
    from?: string;
    onclose: () => void;
    /** Folders or messages are not where they were. */
    onchanged: () => void;
  } = $props();

  let rules: Rule[] | null = $state(null);
  let others = $state(false);
  let error: string | null = $state(null);
  let busy = $state(false);
  /** The rule being written, its texts as the user types them. */
  let editing: { id?: string; enabled: boolean; from: string; to: string; subject: string; moveTo: string; markSeen: boolean } | null = $state(null);
  /** The choice of a new folder, which is made once the rule is saved. */
  const NEW = "new";
  let newFolder = $state("");
  /** The rule is to sort what is in the inbox already, too. */
  let existing = $state(false);
  let applied: number | null = $state(null);

  const targets = $derived(tree(folders, NO_SETTINGS, true).filter(({ folder }) => folder.role !== "drafts" && folder.role !== "sent" && folder.role !== "inbox" && folder.role !== "snoozed"));

  function edit(rule: Rule) {
    const field = (texts: string[]) => texts.join("; ");
    editing = { ...rule, from: field(rule.from), to: field(rule.to), subject: field(rule.subject), moveTo: rule.moveTo ?? "" };
    newFolder = "";
    existing = false;
    applied = null;
  }

  // Another account is another component.
  // svelte-ignore state_referenced_locally
  if (from) edit({ ...EMPTY, from: [from] });

  const explain = (e: unknown) => (e instanceof DockpostError && e.code === "not-permitted" ? t("rules.notPermitted") : errorMessage(e));

  async function load() {
    try {
      ({ rules, others } = await dockpost.mail.rules(account.id));
    } catch (e) {
      error = explain(e);
    }
  }
  void load();

  async function change(work: () => Promise<void>): Promise<boolean> {
    busy = true;
    error = null;
    try {
      await work();
      return true;
    } catch (e) {
      error = explain(e);
      return false;
    } finally {
      // Also after a failure: what the server has is what counts.
      if (!editing) await load();
      busy = false;
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!editing) return;
    const rule: Rule = { ...$state.snapshot(editing), from: texts(editing.from), to: texts(editing.to), subject: texts(editing.subject), moveTo: editing.moveTo || null };
    if (!rule.from.length && !rule.to.length && !rule.subject.length) return void (error = t("rules.needsText"));
    if (!rule.moveTo && !rule.markSeen) return void (error = t("rules.needsAction"));
    const inbox = existing && folders.find((f) => f.role === "inbox")?.id;
    const saved = await change(async () => {
      if (rule.moveTo === NEW) {
        rule.moveTo = (await dockpost.mail.createFolder({ account: account.id, name: newFolder })).id;
        // A second try must not make it again.
        editing!.moveTo = rule.moveTo;
        onchanged();
      }
      await dockpost.mail.saveRule({ account: account.id, rule });
    });
    if (!saved) return;
    // The list shows it at once, and has its ID once it is loaded again.
    if (rules) rules = rule.id ? rules.map((r) => (r.id === rule.id ? rule : r)) : [...rules, rule];
    editing = null;
    busy = true;
    if (inbox) {
      try {
        applied = await applyTo(dockpost, account.id, inbox, rule);
      } catch (e) {
        error = explain(e);
      }
      onchanged();
    }
    await load();
    busy = false;
  }
</script>

<Dialog title={t(!editing ? "rules" : editing.id ? "rules.edit" : "rules.new")} {onclose}>
  {#if editing}
    <form onsubmit={save}>
      <p class="muted">{t("rules.hint")}</p>
      <label class="field">{t("rules.from")}<input bind:value={editing.from} /></label>
      <label class="field">{t("rules.to")}<input bind:value={editing.to} /></label>
      <label class="field">{t("rules.subject")}<input bind:value={editing.subject} /></label>
      <label class="field">
        {t("message.moveTo")}
        <select bind:value={editing.moveTo}>
          <option value="">{t("rules.stay")}</option>
          {#each targets as { folder, depth } (folder.id)}
            <option value={folder.id}>{"\u00a0\u00a0".repeat(depth)}{folder.name}</option>
          {/each}
          {#if account.features.includes("folders")}<option value={NEW}>{t("folders.new")}</option>{/if}
        </select>
      </label>
      {#if editing.moveTo === NEW}<label class="field">{t("folder.name")}<input bind:value={newFolder} required maxlength="200" /></label>{/if}
      <label class="check"><input type="checkbox" bind:checked={editing.markSeen} />{t("message.markRead")}</label>
      <label class="check"><input type="checkbox" bind:checked={existing} />{t("rules.existing")}</label>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="answers">
        <Button type="button" onclick={() => ((editing = null), (error = null))}>{t("remove.cancel")}</Button>
        <Button variant="primary" type="submit" disabled={busy}>{t(busy ? "rules.saving" : "rules.save")}</Button>
      </div>
    </form>
  {:else}
    <p class="muted">{t("rules.about", { account: account.name })}</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if applied !== null}<p role="status">{t("rules.applied", { count: applied })}</p>{/if}
    {#if rules}
      <ul aria-label={t("rules")}>
        {#each rules as rule (rule.id)}
          <li class:off={!rule.enabled}>
            <label class="check">
              <input type="checkbox" checked={rule.enabled} disabled={busy} onchange={() => change(() => dockpost.mail.saveRule({ account: account.id, rule: { ...$state.snapshot(rule), enabled: !rule.enabled } }))} />
              <span>{looksFor(rule)}<br /><span class="muted">{does(rule, folders)}</span></span>
            </label>
            <span class="tools">
              <Button variant="quiet" disabled={busy} onclick={() => ((error = null), edit($state.snapshot(rule)))}>{t("rules.change")}</Button>
              <Button variant="quiet" disabled={busy} onclick={() => change(() => dockpost.mail.removeRule({ account: account.id, id: rule.id! }))}>{t("message.delete")}</Button>
            </span>
          </li>
        {:else}
          <li class="muted">{t("rules.none")}</li>
        {/each}
      </ul>
      {#if others}<p class="muted">{t("rules.others")}</p>{/if}
    {:else if !error}
      <Placeholder label={t("rules.loading")} lines={3} />
    {/if}
    <div class="answers">
      <Button onclick={onclose}>{t("rules.close")}</Button>
      <Button variant="primary" disabled={!rules || busy} onclick={() => ((error = null), edit(EMPTY))}>{t("rules.new")}</Button>
    </div>
  {/if}
</Dialog>

<style>
  ul {
    list-style: none;
    margin: 12px 0;
    padding: 0;
    max-height: 50vh;
    overflow-y: auto;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  .off .check > span {
    opacity: 0.6;
  }
  .check {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .tools {
    flex: none;
  }
  p {
    margin: 0 0 12px;
  }
</style>
