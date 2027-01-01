<script lang="ts">
  /** Grey lines in the place of a text that is on its way; `label` says so to a screen reader. */
  let { label, lines = 5 }: { label: string; lines?: number } = $props();
</script>

<div role="status" aria-label={label}>
  {#each { length: lines }, i (i)}<span></span>{/each}
</div>

<style>
  div {
    display: grid;
    gap: 12px;
    padding: 20px;
  }
  span {
    width: 90%;
    height: 10px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--muted) 30%, transparent);
  }
  span:nth-child(3n + 2) {
    width: 75%;
  }
  span:last-child {
    width: 45%;
  }
  @media (prefers-reduced-motion: no-preference) {
    div {
      animation: wait 1.2s ease-in-out infinite alternate;
    }
  }
  @keyframes wait {
    to {
      opacity: 0.45;
    }
  }
</style>
