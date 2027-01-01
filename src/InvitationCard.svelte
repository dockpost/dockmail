<script lang="ts">
  import { Button } from "@dockpost/components";
  import type { Action, Dockpost, EmailRef, GuestAnswer, Invitation, InvitationAction } from "@dockpost/sdk";

  import { meetingTime, repeats } from "./format";
  import { errorMessage, t } from "./i18n.svelte";
  import Icon from "./Icon.svelte";

  /** The meeting a message invites to, with the answers to it, or what a guest answered; nothing shows if there is none. */
  let { dockpost, ref, onanswer }: { dockpost: Dockpost; ref: EmailRef; onanswer?: () => void } = $props();

  const LABELS: Record<InvitationAction, string> = { accepted: "accept", tentative: "maybe", declined: "decline", added: "add", removed: "remove" };
  const ANSWERS: Partial<Record<InvitationAction, string>> = { accepted: "accepted", tentative: "maybe", declined: "declined" };

  let meeting = $state<Invitation | null>(null);
  let reply = $state<GuestAnswer | null>(null);
  /** What shows a day, such as the calendar. */
  let calendar = $state<Action | null>(null);
  /** On its way: it shows as done already. */
  let sending = $state(false);
  let error: string | null = $state(null);
  /** What the calendar did not take, to try again. */
  let missed: { action: InvitationAction; detail: string } | null = $state(null);

  const answered = $derived(meeting?.answer && ANSWERS[meeting.answer]);
  /** Answered here, so the answer is to the meeting as it is now. */
  let renewed = $state(false);
  const current = $derived(renewed || meeting?.state !== "changed");

  // Without an answer, such as offline, the message shows as any other. Another message is another component.
  // svelte-ignore state_referenced_locally
  dockpost.mail.invitation({ ...ref, answers: true }).then(
    (found) => {
      if (found?.kind === "answer") reply = found;
      else meeting = found;
      // A window of its own has no other views to show.
      if (found && !dockpost.window) dockpost.actions.list("date").then(([first]) => (calendar = first ?? null), () => {});
    },
    () => {},
  );

  function show(at: Action, start: string) {
    // The day it is here, as `YYYY-MM-DD`.
    const date = start.length > 10 ? new Date(start).toLocaleDateString("sv") : start;
    dockpost.actions.invoke(at, { date }).catch((e) => (error = errorMessage(e)));
  }

  async function answer(action: InvitationAction) {
    if (!meeting || sending) return;
    const before = $state.snapshot(meeting);
    const again = renewed;
    const answers = ANSWERS[action] !== undefined;
    const there = action !== "declined" && action !== "removed";
    sending = true;
    error = missed = null;
    renewed = true;
    onanswer?.();
    meeting = {
      ...before,
      answer: answers ? action : before.answer,
      actions: answers ? before.actions : [],
      inCalendar: answers ? before.inCalendar && there : there,
    };
    try {
      const { calendarError } = await dockpost.mail.answerInvitation(ref, action);
      if (calendarError) missed = { action, detail: calendarError };
      if (calendarError) meeting = { ...meeting, inCalendar: before.inCalendar };
    } catch (e) {
      meeting = before;
      renewed = again;
      error = errorMessage(e);
    } finally {
      sending = false;
    }
  }
</script>

{#snippet day(start: string)}
  {#if calendar}
    {@const at = calendar}
    <p><button class="link" onclick={() => show(at, start)}>{at.title}</button></p>
  {/if}
{/snippet}

{#if reply}
  {@const { guest, answer: said, state, title, allDay, start, end } = reply}
  <section aria-label={t("guestAnswer")}>
    <Icon name="calendar" size={18} />
    <div class="about">
      <p class="note">{t(`guestAnswer.${said}`, { name: guest.name || guest.email })}</p>
      <h2>{title || t("noSubject")}</h2>
      {#if start && end}<p>{meetingTime({ allDay, start, end })}</p>{/if}
      {#if state === "outdated" || state === "doubtful"}<p class="muted">{t(`guestAnswer.${state}`, { email: guest.email })}</p>{/if}
      {#if start}{@render day(start)}{/if}
      {#if error}<p class="note" role="alert">{error}</p>{/if}
    </div>
  </section>
{:else if meeting}
  <section aria-label={t("invitation")}>
    <Icon name="calendar" size={18} />
    <div class="about">
      {#if meeting.kind === "cancelled"}<p class="note">{t("invitation.cancelled")}</p>
      {:else if meeting.state !== "new"}<p class="note">{t(`invitation.${meeting.state}`)}</p>{/if}
      <h2 class:off={meeting.kind === "cancelled" || meeting.state === "outdated"}>{meeting.title || t("noSubject")}</h2>
      <p>{meetingTime(meeting)}{#if meeting.recurrence}<span class="muted">{` · ${repeats(meeting.recurrence)}`}</span>{/if}</p>
      {#if meeting.location}<p>{meeting.location}</p>{/if}
      <!-- With the address: the answer goes there, whoever the message says it is from. -->
      {#if meeting.organizer}
        {@const { name, email } = meeting.organizer}
        <p class="muted">{t("invitation.organizer", { name: name && name !== email ? `${name} <${email}>` : email })}</p>
      {/if}
      {#if meeting.actions.length && meeting.busy !== null && meeting.kind !== "cancelled"}
        <p class:note={meeting.busy} class:muted={!meeting.busy}>{t(meeting.busy ? "invitation.busy" : "invitation.free")}</p>
      {/if}
      {#if meeting.actions.length}
        <div class="answers">
          {#each meeting.actions as action (action)}
            {@const chosen = current && meeting.answer === action}
            <Button
              variant={chosen ? "primary" : "default"}
              aria-pressed={ANSWERS[action] ? chosen : undefined}
              disabled={sending && !chosen}
              onclick={() => answer(action)}
            >
              {t(action === "added" && !current ? "invitation.update" : `invitation.${LABELS[action]}`)}
            </Button>
          {/each}
        </div>
      {/if}
      <!-- Below the buttons, which stay under the pointer; the chosen one says the answer itself. -->
      {#if answered && (!current || !meeting.actions.length)}
        <p class="muted" role="status">{t(current ? "invitation.answer" : "invitation.before", { answer: t(`invitation.${answered}`) })}</p>
      {/if}
      {#if meeting.inCalendar !== null && !meeting.actions.length && meeting.state !== "outdated"}
        <p class="muted" role="status">{t(meeting.inCalendar ? "invitation.there" : "invitation.gone")}</p>
      {/if}
      {@render day(meeting.start)}
      {#if error}<p class="note" role="alert">{error}</p>{/if}
      {#if missed}
        {@const { action, detail } = missed}
        <p class="note" role="alert">
          {#if ANSWERS[action]}{t("invitation.told")}{/if}
          {t("invitation.failed", { detail })}
          <Button onclick={() => answer(action)}>{t("invitation.retry")}</Button>
        </p>
      {/if}
    </div>
  </section>
{/if}

<style>
  section {
    display: flex;
    gap: 12px;
    padding: 12px 20px;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  section > :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--accent);
  }
  .about {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  .off {
    text-decoration: line-through;
  }
  p {
    margin: 2px 0 0;
  }
  .note {
    font-weight: 600;
  }
  .muted {
    color: var(--muted);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
</style>
