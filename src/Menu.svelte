<script lang="ts" module>
  export interface MenuItem {
    label: string;
    run: () => unknown;
    /** The key that does the same without the menu. */
    shortcut?: string;
    disabled?: boolean;
    /** Set for what the menu turns on and off. */
    checked?: boolean;
    /** Set apart from the items above it. */
    apart?: boolean;
  }
</script>

<script lang="ts">
  import { onMount } from "svelte";

  /** A menu at a point of the view, kept inside it, which is as far as it can draw. */
  let { label, x, y, items, onclose }: { label: string; x: number; y: number; items: MenuItem[]; onclose: () => void } = $props();

  let element: HTMLElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  const opener = document.activeElement;

  onMount(() => element?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus());

  function close() {
    onclose();
    if (opener instanceof HTMLElement) opener.focus();
  }

  let typed = "";
  let typing: ReturnType<typeof setTimeout> | undefined;

  /** Typing goes to the first entry that starts so, or else has it somewhere. */
  function jump(key: string) {
    clearTimeout(typing);
    typing = setTimeout(() => (typed = ""), 1000);
    typed += key.toLocaleLowerCase();
    const at = (found: (label: string) => boolean) => items.findIndex((i) => !i.disabled && found(i.label.toLocaleLowerCase()));
    const starts = at((label) => label.startsWith(typed));
    const index = starts === -1 ? at((label) => label.includes(typed)) : starts;
    element?.querySelectorAll<HTMLButtonElement>("button")[index]?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key.length === 1 && (event.key !== " " || typed) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      jump(event.key);
      return;
    }
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const buttons = [...(element?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(at + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    }
  }
</script>

<div class="backdrop" role="presentation" onpointerdown={onclose} oncontextmenu={(e) => (e.preventDefault(), onclose())}></div>
<div
  class="menu"
  role="menu"
  tabindex="-1"
  aria-label={label}
  bind:this={element}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  style:left="{Math.max(8, Math.min(x, innerWidth - width - 8))}px"
  style:top="{Math.max(8, Math.min(y, innerHeight - height - 8))}px"
  {onkeydown}
>
  {#each items as item, index (index)}
    <button role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={item.checked} aria-label={item.label} class:apart={item.apart} disabled={item.disabled} onpointermove={(e) => e.currentTarget.focus()} onclick={() => (close(), item.run())}>
      {#if item.checked !== undefined}<span class="check" aria-hidden="true">{item.checked ? "✓" : ""}</span>{/if}{item.label}{#if item.shortcut}<kbd aria-hidden="true">{item.shortcut}</kbd>{/if}
    </button>
  {/each}
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 10;
  }
  .menu {
    position: fixed;
    z-index: 11;
    box-sizing: border-box;
    /* As wide as its entries wherever it is: squeezed at the edge they wrap, and then jump. */
    width: max-content;
    min-width: 180px;
    max-width: calc(100vw - 16px);
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
  }
  button {
    all: unset;
    box-sizing: border-box;
    flex: none;
    display: flex;
    justify-content: space-between;
    gap: 24px;
    padding: 6px 10px;
    border-radius: 6px;
    color: var(--ink);
    cursor: pointer;
  }
  .apart {
    margin-top: 9px;
  }
  .apart::before {
    content: "";
    position: absolute;
    left: 4px;
    right: 4px;
    translate: 0 -11px;
    border-top: 1px solid var(--line);
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  button:focus {
    background: var(--accent);
    color: var(--accent-ink);
  }
  button:focus :is(kbd, .check) {
    color: inherit;
  }
  .check {
    width: 12px;
    margin-right: -14px;
    color: var(--accent);
  }
  kbd {
    font: inherit;
    color: var(--muted);
  }
</style>
