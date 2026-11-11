import { APPROVAL_MODES, type ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import { FLOW_TRIGGERS, type FlowTrigger, type RecordedFlowTrigger } from "@powerloom/db/src/models/FlowTrigger";
import type { FlowStartedBy } from "@powerloom/core/src/models/FlowStartedBy";
import type { FlowSettings } from "@/models/FlowSettings";

export const NO_SETTINGS: FlowSettings = { trigger: null, approval: "ask" };

export const TRIGGER_LABELS: Record<RecordedFlowTrigger, string> = {
  "ado.newBug": "New bug",
  "ado.newPbi": "New PBI",
  // Not a choice any more (folded into New PBI): the label of executions it started before.
  "ado.newTask": "New ADO task (old)",
  "pr.assigned": "PR assigned",
  "pr.newComment": "New PR comment",
};

export const APPROVAL_LABELS: Record<ApprovalMode, string> = { ask: "Ask", auto: "Auto" };

export { APPROVAL_MODES, FLOW_TRIGGERS };

/** The select's value for a trigger: "" for none. */
export function triggerValue(trigger: FlowTrigger | null): string {
  return trigger ?? "";
}

/** The trigger a select value stands for: null for "" (none) and for anything that is not one. */
export function triggerOf(value: string): FlowTrigger | null {
  return (FLOW_TRIGGERS as readonly string[]).includes(value) ? (value as FlowTrigger) : null;
}

/** How many of the other saved flows have the trigger (none has no sharing). */
export function sharedTriggerCount(trigger: FlowTrigger | null, others: readonly (FlowSettings | null)[]): number {
  return trigger === null ? 0 : others.filter((other) => other?.trigger === trigger).length;
}

/** The note under a shared trigger: each event starts a paid run per flow. */
export function sharedTriggerNote(count: number): string | null {
  if (count === 0) {
    return null;
  }

  return `${count} other ${count === 1 ? "flow uses" : "flows use"} it: an event starts a paid run in each`;
}

/** "New bug 12345" (what started an execution) or "Start over of FX-1" (a start over carries no event of its own); null for a run by hand. */
export function startedByLabel(startedBy: FlowStartedBy | null, startedOverFrom: string | null = null): string | null {
  if (startedBy === null) {
    return startedOverFrom === null ? null : `Start over of ${startedOverFrom}`;
  }

  return `${TRIGGER_LABELS[startedBy.trigger]} ${startedBy.subject}`;
}
