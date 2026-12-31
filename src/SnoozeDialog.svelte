<script lang="ts">
  import { Button } from "@dockpost/components";

  import Dialog from "./Dialog.svelte";
  import { t } from "./i18n.svelte";
  import { fields, suggestions } from "./later";

  /** Asks for the time a snoozed message comes back at. */
  let { onclose, onpick }: { onclose: () => void; onpick: (until: Date) => void } = $props();

  const chosen = $state(fields(suggestions().find((s) => s.id === "tomorrow")!.at));
  let error: string | null = $state(null);

  function pick(event: SubmitEvent) {
    event.preventDefault();
    const until = new Date(`${chosen.date}T${chosen.time}`);
    if (until.getTime() > Date.now()) onpick(until);
    else error = t("later.past");
  }
</script>

<Dialog title={t("snooze")} {onclose}>
  <form onsubmit={pick}>
    <label class="field">{t("later.date")}<input type="date" required bind:value={chosen.date} /></label>
    <label class="field">{t("later.time")}<input type="time" required bind:value={chosen.time} /></label>
    <p class="muted">{t("snooze.note")}</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="answers">
      <Button type="button" onclick={onclose}>{t("remove.cancel")}</Button>
      <Button variant="primary" type="submit">{t("snooze.set")}</Button>
    </div>
  </form>
</Dialog>
