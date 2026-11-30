import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import { FLOW_TRIGGERS, MAIL_TRIGGER, SCHEDULE_TRIGGER, type FlowTrigger, type MailTriggerFilter, type RecordedFlowTrigger } from "@powerloom/db/src/models/FlowTrigger";
import type { FlowStartedBy } from "@powerloom/core/src/models/FlowStartedBy";
import type { VaultIntegrations } from "@powerloom/core/src/models/VaultIntegrations";
import type { FlowSettings } from "@/models/FlowSettings";
import { customCronNote, scheduleProblem, zonedScheduleSummary } from "@powerloom/core/src/schedulePreset";
import { scheduleNextText } from "@powerloom/core/src/scheduleNextText";

export const NO_SETTINGS: FlowSettings = { trigger: null, approval: "ask", triggerFilter: null, schedule: null };

export const TRIGGER_LABELS: Record<RecordedFlowTrigger, string> = {
  "ado.newBug": "New bug",
  "ado.newPbi": "New PBI",
  // Not a choice any more (folded into New PBI): the label of executions it started before.
  "ado.newTask": "New ADO task (old)",
  "pr.assigned": "PR assigned",
  "pr.newComment": "New PR comment",
  "mail.new": "New mail",
  "vault.newDraft": "New draft",
  schedule: "Schedule",
};

const SUMMARY_MAX_LENGTH = 28;
/** How many runs the menu and the tooltip list: an every-4-hours schedule then shows 09, 13, 17 and not just the next one. */
export const NEXT_RUNS_SHOWN = 3;

const APPROVAL_TOGGLE_TITLES: Record<ApprovalMode, string> = {
  ask: "Ask: a person approves plans and calls to agents, and answers questions. Click to switch to Auto",
  auto: "Auto: suggested defaults are taken; only a question without one waits. Click to switch to Ask",
};

export { FLOW_TRIGGERS };

/** What hovering the header's approval chip says: the mode the flow is in, what that means for every execution and what a click does. */
export function approvalToggleTitle(approval: ApprovalMode): string {
  return APPROVAL_TOGGLE_TITLES[approval];
}

const PULL_REQUEST_TRIGGERS: readonly (FlowTrigger | null)[] = ["pr.assigned", "pr.newComment"];

/** What a flow with a pull request trigger in a vault without a pull request source is marked with. */
export const NEEDS_PULL_REQUEST_SOURCE = "needs Azure DevOps or GitHub";

/** A pull request trigger can never fire in a vault with neither Azure DevOps nor GitHub. */
export function needsPullRequestSource(trigger: FlowTrigger | null, integrations: VaultIntegrations): boolean {
  return PULL_REQUEST_TRIGGERS.includes(trigger) && !integrations.ado && !integrations.github;
}

/** The menu's triggers for a vault: those that can never fire there are left out, unless the flow already has one (the menu marks it instead of dropping it silently). */
export function triggerChoicesOf(integrations: VaultIntegrations, current: FlowTrigger | null): (FlowTrigger | null)[] {
  return [null, ...FLOW_TRIGGERS].filter((choice) => choice === current || !needsPullRequestSource(choice, integrations));
}

const APPROVAL_LABELS: Record<ApprovalMode, string> = { ask: "Ask", auto: "Auto" };

/** The approval chip's text: the mode the flow is in, not the mode a click would switch to. */
export function approvalLabel(approval: ApprovalMode): string {
  return APPROVAL_LABELS[approval];
}

/** When a Schedule flow runs next, on the viewer's clock ("Next: Tue 09:00, 13:00, 17:00 (your time)"); empty for any other trigger, a schedule the server would refuse, or while the browser's zone is not known yet. */
export function nextRunNote(settings: FlowSettings, browserZone: string | null, now: Date): string {
  if (browserZone === null || settings.trigger !== SCHEDULE_TRIGGER || settings.schedule === null || scheduleProblemOf(settings) !== null) {
    return "";
  }

  return scheduleNextText(settings.schedule.cron, settings.schedule.timeZone, NEXT_RUNS_SHOWN, browserZone, now);
}

/** The chip's tooltip: the trigger as named, the flows that share it, that it is not saved yet, and when it runs next. */
export function triggerTitle(named: string, sharedNote: string | null, isUnsaved: boolean, nextNote: string): string {
  const parts = [`Trigger: ${named}`, sharedNote, isUnsaved ? "Not saved yet: it applies when you save" : null, nextNote === "" ? null : nextNote];

  return parts.filter((part) => part !== null).join(". ");
}

/** The trigger (its mail filter or schedule included) differs from the saved one; a flow never saved has a changed trigger once it has one. */
export function isTriggerUnsaved(settings: FlowSettings, saved: FlowSettings | null): boolean {
  if (saved === null) {
    return settings.trigger !== null;
  }

  return settings.trigger !== saved.trigger || triggerFilterKey(settings) !== triggerFilterKey(saved) || scheduleKey(settings) !== scheduleKey(saved);
}

/** A trigger's name in the header's menu and tooltip: "Manual" while the flow runs by hand only (the stored value stays null). */
export function triggerName(trigger: FlowTrigger | null): string {
  return trigger === null ? "Manual" : TRIGGER_LABELS[trigger];
}

/** The trigger's pill: its name, and for New mail the sender (else the subject text) it waits for, for Schedule how often, so the pill says what starts the flow; "mailbox removed" when the filter names a mailbox that is gone. */
export function triggerSummary(settings: FlowSettings, isMailboxRemoved = false, browserZone: string | null = null): string {
  if (settings.trigger === SCHEDULE_TRIGGER && settings.schedule !== null) {
    return `${triggerName(settings.trigger)} · ${zonedScheduleSummary(settings.schedule.cron, settings.schedule.timeZone, browserZone)}`;
  }

  if (settings.trigger !== MAIL_TRIGGER) {
    return triggerName(settings.trigger);
  }

  const wanted = mailFilterWanted(settings.triggerFilter);
  const parts = [triggerName(settings.trigger), wanted === "" ? "" : shortened(wanted), isMailboxRemoved ? "mailbox removed" : ""];

  return parts.filter((part) => part !== "").join(" · ");
}

/** The cron a Schedule pill could not put in words, for a smaller line after the summary; null for any other trigger or one the summary says in words. */
export function triggerCronNote(settings: FlowSettings): string | null {
  return settings.trigger === SCHEDULE_TRIGGER && settings.schedule !== null ? customCronNote(settings.schedule.cron) : null;
}

/** What keeps a Schedule flow from being saved: its cron is not one the server takes; null for any other flow or a good schedule. */
export function scheduleProblemOf(settings: FlowSettings): string | null {
  return settings.trigger === SCHEDULE_TRIGGER && settings.schedule !== null ? scheduleProblem(settings.schedule.cron) : null;
}

function mailFilterWanted(filter: MailTriggerFilter | null): string {
  return filter?.sender?.trim() || (filter?.subject?.trim() ? `"${filter.subject.trim()}"` : "");
}

function shortened(text: string): string {
  return text.length > SUMMARY_MAX_LENGTH ? `${text.slice(0, SUMMARY_MAX_LENGTH - 1)}…` : text;
}

/** The filter as a save would send it: blank texts are no condition, and only a New mail flow has one. Two settings with the same key save the same. */
export function triggerFilterKey(settings: FlowSettings): string {
  const filter = settings.trigger === MAIL_TRIGGER ? settings.triggerFilter : null;

  return JSON.stringify([filter?.mailbox?.trim() || null, filter?.sender?.trim() || null, filter?.subject?.trim() || null, filter?.requireDmarcPass === true]);
}

/** The schedule as a save would send it: only a Schedule flow has one. Two settings with the same key save the same. */
export function scheduleKey(settings: FlowSettings): string {
  return JSON.stringify(settings.trigger === SCHEDULE_TRIGGER ? [settings.schedule?.cron.trim() ?? null, settings.schedule?.timeZone ?? null] : null);
}

/** How many of the other saved flows have the trigger (none has no sharing, and a schedule is each flow's own timetable: no event is shared). */
export function sharedTriggerCount(trigger: FlowTrigger | null, others: readonly (FlowSettings | null)[]): number {
  return trigger === null || trigger === SCHEDULE_TRIGGER ? 0 : others.filter((other) => other?.trigger === trigger).length;
}

/** The note under a shared trigger: each event starts a paid run per flow. */
export function sharedTriggerNote(count: number): string | null {
  if (count === 0) {
    return null;
  }

  return `${count} other ${count === 1 ? "flow uses" : "flows use"} it: an event starts a paid run in each`;
}

/** "New bug 12345" (what started an execution) or "Re-run of FX-1" (a re-run carries no event of its own); null for a run by hand. */
export function startedByLabel(startedBy: FlowStartedBy | null, startedOverFrom: string | null = null): string | null {
  if (startedBy === null) {
    return startedOverFrom === null ? null : `Re-run of ${startedOverFrom}`;
  }

  return `${TRIGGER_LABELS[startedBy.trigger]} ${startedBy.subject}`;
}
