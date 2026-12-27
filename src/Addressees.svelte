<script lang="ts">
  import type { Recipient } from "@dockpost/sdk";

  import { t } from "./i18n.svelte";

  /** Whom a message went to, below its sender. */
  let { to, cc = [] }: { to: Recipient[]; cc?: Recipient[] } = $props();
</script>

{#each [["compose.to", to], ["compose.cc", cc]] as const as [label, people] (label)}
  {#if people.length}
    <p>
      {t(label)}:
      {#each people as person, index (index)}{index ? ", " : ""}<span title={person.email}>{person.name || person.email}</span>{/each}
    </p>
  {/if}
{/each}

<style>
  p {
    margin: 0;
    max-height: 4.4em;
    overflow-y: auto;
    overflow-wrap: anywhere;
    color: var(--muted);
    font-size: 13px;
  }
</style>
