<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Account, Mailbox, Dockpost } from "@dockpost/sdk";
  import { slide } from "svelte/transition";

  import { type FolderSettings, NO_SETTINGS, arrange, expandedTo, iconOf, moveBefore, settingsKey, siblings, tree } from "./folders";
  import { errorMessage, t } from "./i18n.svelte";
  import { ALL } from "./joined";
  import Icon from "./Icon.svelte";
  import FolderDialog from "./FolderDialog.svelte";
  import Menu from "./Menu.svelte";
  import { ICON_NAMES, type IconName } from "./icons";

  let {
    dockpost,
    accounts,
    folders,
    open,
    all,
    onopen,
    onmarkread,
    oncompose,
    onsync,
    syncing,
    accepts,
    onmovehere,
    onchanged,
    onrules,
  }: {
    dockpost: Dockpost;
    accounts: Account[];
    folders: Record<string, Mailbox[]>;
    open: { account: string; mailbox: string } | null;
    /** The unread messages in all inboxes together, if there are several. */
    all: number | null;
    onopen: (account: string, mailbox: string) => void;
    onmarkread: (account: string, mailbox: string) => void;
    oncompose: () => void;
    onsync: () => void;
    syncing: boolean;
    /** The account whose message is being dragged: its folders take the message. */
    accepts: string | null;
    onmovehere: (folder: Mailbox) => void;
    /** A folder was created, renamed, moved or deleted, in the user's words. */
    onchanged: (account: string, done: string) => void;
    onrules: (account: string) => void;
  } = $props();

  let settings: Record<string, FolderSettings> = $state({});
  let editing: string | null = $state(null);
  let picking: string | null = $state(null);
  let dragging: string | null = null;
  let error: string | null = $state(null);
  /** The folder whose context menu is open, and where. */
  let menu: { account: string; folder: Mailbox; x: number; y: number } | null = $state(null);
  /** What the user is asked about a folder. */
  let asking: { kind: "create" | "change" | "delete"; account: string; folder: Mailbox } | null = $state(null);
  /** The folder a dragged message is over. */
  let over: string | null = $state(null);

  function openMenu(event: MouseEvent, account: string, folder: Mailbox) {
    event.preventDefault();
    document.getElementById(`f-${folder.id}`)?.focus();
    menu = { account, folder, x: event.clientX, y: event.clientY };
  }

  function menuItems(account: string, folder: Mailbox) {
    const features = accounts.find((a) => a.id === account)?.features ?? [];
    const ask = (kind: "create" | "change" | "delete") => () => (asking = { kind, account, folder });
    return [
      { label: t("folders.open"), run: () => onopen(account, folder.id) },
      { label: t("folders.markRead"), disabled: !folder.unread, run: () => onmarkread(account, folder.id) },
      ...(features.includes("folders") ? [{ label: t("folders.new"), run: ask("create") }] : []),
      // The mailbox needs its own folders, such as the Inbox.
      ...(features.includes("folders") && !folder.role
        ? [
            { label: t("folders.change"), run: ask("change") },
            { label: t("folders.delete"), run: ask("delete") },
          ]
        : []),
      ...(features.includes("rules") ? [{ label: t("folders.rules"), run: () => onrules(account) }] : []),
      ...(account === ALL.account ? [] : [{ label: t("folders.editAll"), run: () => toggleEditing(account) }]),
    ];
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Set for a moment when editing starts or ends: only then do folders slide in and out, not as they load. */
  let switching = $state(false);
  let switchTimer: ReturnType<typeof setTimeout> | undefined;

  function toggleEditing(account: string) {
    editing = editing === account ? null : account;
    picking = null;
    switching = true;
    clearTimeout(switchTimer);
    switchTimer = setTimeout(() => (switching = false), 400);
  }

  $effect(() => {
    for (const { id } of accounts) {
      if (id in settings) continue;
      settings[id] = NO_SETTINGS;
      dockpost.storage
        .get<FolderSettings>(settingsKey(id))
        .then((stored) => stored && (settings[id] = { ...NO_SETTINGS, ...stored }))
        .catch((e) => (error = errorMessage(e)));
    }
  });

  const mine = (account: string) => settings[account] ?? NO_SETTINGS;
  const arranged = (account: string) => arrange(folders[account] ?? [], mine(account));

  function save(account: string, change: Partial<FolderSettings>) {
    const next = { ...$state.snapshot(mine(account)), ...change };
    settings[account] = next;
    dockpost.storage.set(settingsKey(account), next).catch((e) => (error = errorMessage(e)));
  }

  function moveTo(account: string, id: string, before: string | null) {
    save(account, { order: moveBefore(arranged(account).map((f) => f.id), id, before) });
  }

  /** Moves a folder among its siblings; one past the last sibling puts it at the end. */
  function shift(account: string, folder: Mailbox, by: -1 | 1) {
    const order = siblings(folders[account] ?? [], mine(account), folder);
    const at = order.indexOf(folder.id);
    moveTo(account, folder.id, by === -1 ? (order[at - 1] ?? order[0]!) : (order[at + 2] ?? null));
  }

  const isFirst = (account: string, folder: Mailbox) => siblings(folders[account] ?? [], mine(account), folder)[0] === folder.id;

  function toggleExpanded(account: string, id: string) {
    const expanded = mine(account).expanded;
    save(account, { expanded: expanded.includes(id) ? expanded.filter((e) => e !== id) : [...expanded, id] });
  }

  function toggleHidden(account: string, id: string) {
    const hidden = mine(account).hidden;
    save(account, { hidden: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] });
  }

  function setIcon(account: string, id: string, icon: IconName) {
    save(account, { icons: { ...mine(account).icons, [id]: icon } });
    picking = null;
  }
</script>

<nav aria-label={t("folders")} class:wide={editing !== null}>
  {#if accounts.length}
    <div class="compose">
      <Button variant="primary" onclick={oncompose} title="{t('command.compose')} (C)"><Icon name="compose" />{t("command.compose")}</Button>
      <Button variant="quiet" onclick={onsync} disabled={syncing} title="{t('command.sync')} (G)">
        <span class:spin={syncing}><Icon name="sync" /></span>{t(syncing ? "sync.running" : "command.sync")}
      </Button>
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if accounts.length === 0}<p class="muted">{t("noAccounts")}</p>{/if}
  {#if all !== null}
    {@const folder = { id: ALL.mailbox, name: t("folders.all"), role: "inbox", unread: all } as Mailbox}
    <ul>
      <li>
        <button
          id="f-{folder.id}"
          class="folder"
          class:active={open?.account === ALL.account}
          aria-current={open?.account === ALL.account ? "true" : undefined}
          aria-haspopup="menu"
          onclick={() => onopen(ALL.account, ALL.mailbox)}
          oncontextmenu={(e) => openMenu(e, ALL.account, folder)}
        >
          <Icon name="inbox" />
          <span class="name">{folder.name}</span>
          {#if all}<span class="count">{all}</span>{/if}
        </button>
      </li>
    </ul>
  {/if}
  {#each accounts as account (account.id)}
    {@const isEditing = editing === account.id}
    {@const hidden = mine(account.id).hidden}
    <div class="account">
      <h2>{account.name}</h2>
      <button
        class="edit"
        aria-pressed={isEditing}
        aria-label={t(isEditing ? "folders.done" : "folders.edit")}
        title={t(isEditing ? "folders.done" : "folders.edit")}
        onclick={() => toggleEditing(account.id)}
      >
        <Icon name={isEditing ? "check" : "pencil"} />
      </button>
    </div>
    <ul>
      {#each tree(folders[account.id] ?? [], mine(account.id), isEditing, open?.account === account.id ? open.mailbox : null) as { folder, depth, parent, expanded, hidden, hiddenByParent } (folder.id)}
        {@const icon = iconOf(folder, mine(account.id))}
        <li
          style:--depth={depth}
          class:editing={isEditing}
          class:hidden={isEditing && hidden}
          class:target={accepts === account.id && over === folder.id}
          draggable={isEditing ? "true" : undefined}
          transition:slide={{ duration: switching && !reduced ? 160 : 0 }}
          ondragstart={(e) => {
            if (!isEditing) return;
            dragging = folder.id;
            e.dataTransfer?.setData("text/plain", folder.id);
          }}
          ondragover={(e) => {
            if (accepts === account.id) over = folder.id;
            if (isEditing || accepts === account.id) e.preventDefault();
          }}
          ondragleave={() => (over = null)}
          ondrop={(e) => {
            over = null;
            if (accepts === account.id) {
              e.preventDefault();
              onmovehere(folder);
            }
            if (!isEditing) return;
            e.preventDefault();
            if (dragging && dragging !== folder.id) moveTo(account.id, dragging, folder.id);
            dragging = null;
          }}
        >
          {#if isEditing}
            <span class="grip" aria-hidden="true">⠿</span>
            <button
              class="icon"
              aria-label={t("folders.changeIcon", { name: folder.name })}
              aria-expanded={picking === folder.id}
              onclick={() => (picking = picking === folder.id ? null : folder.id)}
            >
              <Icon name={icon} />
            </button>
            <span class="name" title={folder.name}>{folder.name}</span>
            <button aria-label={t("folders.up", { name: folder.name })} disabled={isFirst(account.id, folder)} onclick={() => shift(account.id, folder, -1)}>↑</button>
            <button aria-label={t("folders.down", { name: folder.name })} onclick={() => shift(account.id, folder, 1)}>↓</button>
            <button
              class="eye"
              aria-pressed={hidden}
              aria-label={t(hidden ? "folders.showLabel" : "folders.hideLabel", { name: folder.name })}
              title={t(hiddenByParent ? "folders.hiddenByParent" : hidden ? "folders.show" : "folders.hide")}
              disabled={hiddenByParent}
              onclick={() => toggleHidden(account.id, folder.id)}
            >
              <Icon name={hidden ? "eyeOff" : "eye"} />
            </button>
          {:else}
            {#if parent}
              <button
                class="chevron"
                class:expanded
                aria-expanded={expanded}
                aria-label={t(expanded ? "folders.collapse" : "folders.expand", { name: folder.name })}
                onclick={() => toggleExpanded(account.id, folder.id)}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>
              </button>
            {:else}
              <span class="chevron" aria-hidden="true"></span>
            {/if}
            <button
              id="f-{folder.id}"
              class="folder"
              class:active={open?.account === account.id && open.mailbox === folder.id}
              aria-current={open?.account === account.id && open.mailbox === folder.id ? "true" : undefined}
              aria-haspopup="menu"
              onclick={() => onopen(account.id, folder.id)}
              oncontextmenu={(e) => openMenu(e, account.id, folder)}
            >
              <Icon name={icon} />
              <span class="name" title={folder.name}>{folder.name}</span>
              {#if folder.unread}<span class="count">{folder.unread}</span>{/if}
            </button>
          {/if}
        </li>
        {#if isEditing && picking === folder.id}
          <li class="picker" role="group" aria-label={t("folders.icons", { name: folder.name })}>
            {#each ICON_NAMES as name (name)}
              <button aria-label={t(`icon.${name}`)} title={t(`icon.${name}`)} aria-pressed={icon === name} onclick={() => setIcon(account.id, folder.id, name)}>
                <Icon {name} size={18} />
              </button>
            {/each}
          </li>
        {/if}
      {/each}
    </ul>
    {#if isEditing}
      {@const inbox = folders[account.id]?.find((f) => f.role === "inbox")}
      <div class="more">
        {#if inbox && account.features.includes("folders")}<Button onclick={() => (asking = { kind: "create", account: account.id, folder: inbox })}>{t("folders.new")}</Button>{/if}
        {#if account.features.includes("rules")}<Button onclick={() => onrules(account.id)}>{t("folders.rules")}</Button>{/if}
      </div>
    {/if}
  {/each}
</nav>

{#if menu}
  <Menu label={menu.folder.name} x={menu.x} y={menu.y} items={menuItems(menu.account, menu.folder)} onclose={() => (menu = null)} />
{/if}

{#if asking}
  {@const { kind, account, folder } = asking}
  <FolderDialog
    {dockpost}
    {account}
    folders={folders[account] ?? []}
    settings={mine(account)}
    {kind}
    {folder}
    onclose={() => (asking = null)}
    ondone={(done, inside) => {
      asking = null;
      if (inside) save(account, { expanded: expandedTo(folders[account] ?? [], mine(account), inside) });
      onchanged(account, done);
    }}
  />
{/if}

<style>
  nav {
    width: 240px;
    transition: width var(--slow, 200ms) ease;
    flex: none;
    box-sizing: border-box;
    padding: 12px 10px;
    overflow-y: auto;
    border-right: 1px solid var(--line);
    background: var(--surface);
  }
  /* The edit controls need room beside the names. */
  nav.wide {
    width: 360px;
  }
  .compose {
    display: grid;
    gap: 4px;
    margin: 0 4px 14px;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: -8px 4px 16px;
  }
  .spin {
    display: inline-flex;
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
  .account {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 0 4px 8px;
  }
  h2 {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  ul {
    list-style: none;
    margin: 0 0 16px;
    padding: 0;
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: var(--radius);
    padding-left: calc(var(--depth, 0) * 14px);
  }
  button {
    all: unset;
    box-sizing: border-box;
    cursor: pointer;
    border-radius: 6px;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .folder {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    color: var(--muted);
  }
  .folder .name {
    color: var(--ink);
  }
  .chevron {
    flex: none;
    width: 18px;
    height: 28px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  button.chevron:hover {
    color: var(--ink);
  }
  .chevron svg {
    transition: rotate var(--fast, 140ms) ease;
  }
  .chevron.expanded svg {
    rotate: 90deg;
  }
  .chevron path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .folder:hover,
  .target {
    background: var(--hover);
  }
  .folder.active {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    box-shadow: inset 3px 0 var(--accent);
    color: var(--ink);
  }
  .folder.active .name {
    font-weight: 600;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    color: var(--accent);
    font-weight: 600;
  }
  .editing {
    padding: 3px 4px 3px calc(4px + var(--depth, 0) * 14px);
    cursor: grab;
    /* The folders that show stand out a little from the hidden ones. */
    background: color-mix(in srgb, var(--accent) 7%, transparent);
    margin-bottom: 2px;
  }
  .editing.hidden {
    background: none;
  }
  .edit {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    color: var(--muted);
  }
  .edit:hover,
  .edit[aria-pressed="true"] {
    background: var(--hover);
    color: var(--ink);
  }
  .compose :global(button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  .editing.hidden .name,
  .editing.hidden .icon {
    opacity: 0.45;
  }
  .editing button {
    display: grid;
    place-items: center;
    padding: 3px 6px;
    color: var(--muted);
    font-size: 12px;
  }
  .editing button:hover:not(:disabled) {
    background: var(--hover);
    color: var(--ink);
  }
  .editing .icon {
    color: var(--ink);
  }
  .grip {
    color: var(--muted);
  }
  .picker {
    flex-wrap: wrap;
    gap: 2px;
    margin: 2px 0 6px 22px;
    padding: 6px;
    background: var(--paper);
    border: 1px solid var(--line);
  }
  .picker button {
    padding: 5px;
    color: var(--ink);
  }
  .picker button:hover,
  .picker button[aria-pressed="true"] {
    background: var(--hover);
  }
  .picker button[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .error {
    color: var(--danger, #c2362f);
    margin: 8px;
  }
  .muted {
    color: var(--muted);
    margin: 8px;
  }
</style>
