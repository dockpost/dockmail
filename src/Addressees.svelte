<script lang="ts">
  import type { Recipient } from "@dockpost/sdk";

  import { t } from "./i18n.svelte";

  /** Whom a message went to, below its sender. */
  let { to, cc = [] }: { to: Recipient[]; cc?: Recipient[] } = $props();
</script>

<!-- In one line: who got a copy is known later, and must not push the message down. -->
<p>
  {#each [["compose.to", to], ["compose.cc", cc]] as const as [label, people] (label)}
    {#if people.length}
      <span class="group">{t(label)}:
        {#each people as person, index (index)}{index ? ", " : ""}<span title={person.email}>{person.name || person.email}</span>{/each}</span>
    {/if}
  {/each}
</p>

<style>
  .group + .group {
    margin-left: 10px;
  }
  p {
    min-height: 1.45em;
    margin: 0;
    max-height: 4.4em;
    overflow-y: auto;
    overflow-wrap: anywhere;
    color: var(--muted);
    font-size: 13px;
  }
</style>
