<script lang="ts">
  import type { Snippet } from "svelte";

  let { title, onclose, children, wide = false }: { title: string; onclose: () => void; children: Snippet; wide?: boolean } = $props();
  const id = $props.id();
</script>

<!-- What is typed here is not meant for the view's own keys. -->
<dialog class:wide aria-labelledby={id} {@attach (dialog: HTMLDialogElement) => dialog.showModal()} {onclose} onkeydown={(e) => e.stopPropagation()}>
  <h2 {id}>{title}</h2>
  {@render children()}
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(460px, calc(100vw - 32px));
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--ink);
    box-shadow: var(--shadow);
    overflow-wrap: anywhere;
  }
  .wide {
    width: min(860px, calc(100vw - 32px));
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.25);
  }
  h2 {
    margin: 0 0 12px;
    font-size: 16px;
  }
  dialog :global(.field) {
    display: grid;
    gap: 4px;
    margin: 0 0 12px;
  }
  dialog :global(:is(.field input, .field select)) {
    box-sizing: border-box;
    width: 100%;
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
  }
  dialog :global(.muted) {
    color: var(--muted);
  }
  dialog :global(.error) {
    color: var(--danger, #c2362f);
  }
  dialog :global(.answers) {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
  }
</style>
