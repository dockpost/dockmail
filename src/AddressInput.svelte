<script lang="ts">
  import type { Address, Dockpost } from "@dockpost/sdk";

  import { complete, formatRecipients, typed } from "./addresses";

  /** A field for addresses that suggests people from the user's mail while an address is typed. */
  let {
    dockpost,
    value = $bindable(),
    input = $bindable(),
    id,
    label,
    oninput,
  }: { dockpost: Dockpost; value: string; input?: HTMLInputElement; id: string; label: string; oninput: () => void } = $props();

  let people: Address[] = $state([]);
  /** The person Enter and Tab take; -1 for none. */
  let selected = $state(-1);
  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function close() {
    asked++;
    clearTimeout(timer);
    people = [];
  }

  function changed() {
    oninput();
    close();
    const { words, whole } = typed(value);
    if (words.length < 2) return;
    const mine = asked;
    timer = setTimeout(async () => {
      const found = await dockpost.mail.people(words).catch(() => []);
      if (mine !== asked) return;
      const taken = value.toLowerCase();
      people = found.filter((p) => p.email.toLowerCase() === words.toLowerCase() || !taken.includes(p.email.toLowerCase()));
      // An address typed in full stays what it is, unless the user picks another.
      selected = whole ? -1 : 0;
    }, 120);
  }

  function take(person: Address | undefined) {
    if (!person || !input) return;
    const { from, text } = complete(value, person);
    input.focus();
    input.setSelectionRange(from, value.length);
    // Typed rather than set, so it can be undone; it fires `input`, which closes the list.
    document.execCommand("insertText", false, text);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.isComposing || event.ctrlKey || event.metaKey) return;
    // Enter in an address never sends the message.
    if (event.key === "Enter") event.preventDefault();
    if (!people.length) return;
    if (event.key === "ArrowDown") selected = (selected + 1) % people.length;
    else if (event.key === "ArrowUp") selected = (Math.max(selected, 0) - 1 + people.length) % people.length;
    else if (event.key === "Escape") close();
    else if ((event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) && selected >= 0) take(people[selected]);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<span class="field">
  <input
    {id}
    bind:this={input}
    bind:value
    oninput={changed}
    {onkeydown}
    onblur={close}
    autocomplete="off"
    role="combobox"
    aria-label={label}
    aria-autocomplete="list"
    aria-expanded={people.length > 0}
    aria-controls="{id}-people"
    aria-activedescendant={people.length && selected >= 0 ? `${id}-person-${selected}` : undefined}
  />
  {#if people.length}
    <!-- Pressing a person must not blur the field before the click takes them. -->
    <ul id="{id}-people" role="listbox" aria-label={label} onmousedown={(e) => e.preventDefault()}>
      {#each people as person, index (person.email)}
        <!-- The keyboard works through the field (aria-activedescendant). -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li id="{id}-person-{index}" role="option" aria-selected={index === selected} title={formatRecipients([person])} onclick={() => take(person)} onmousemove={() => (selected = index)}>
          {#if person.name}<strong>{person.name}</strong>{/if}
          <span>{person.email}</span>
        </li>
      {/each}
    </ul>
  {/if}
</span>

<style>
  .field {
    position: relative;
    flex: 1;
    display: flex;
    min-width: 0;
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    outline: none;
  }
  ul {
    position: absolute;
    top: calc(100% + 6px);
    left: -8px;
    z-index: 5;
    box-sizing: border-box;
    width: min(420px, 100%);
    margin: 0;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    list-style: none;
  }
  li {
    padding: 6px 10px;
    border-radius: 6px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    cursor: pointer;
  }
  li[aria-selected="true"] {
    background: var(--hover);
  }
  strong {
    margin-right: 6px;
    color: var(--ink);
    font-weight: 500;
  }
</style>
