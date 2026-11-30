import type { localItem } from "@powerloom/db";
import { agentIdOf } from "./agentStages";
import type { RerunCandidate } from "./models/RerunCandidate";

const RERUNNABLE: string[] = ["done", "blocked", "cancelled"];

type ItemRow = typeof localItem.$inferSelect;

// "Continue" and "Re-run" on a finished, blocked or cancelled agent task (user decision 2026-10-02; a cancel must be undoable, 2026-11-19), or on one that failed
// and waits for another attempt (user request 2026-10-25), are PowerLoom's (TaskRerun). The task's page offers them for exactly these
// tasks: an agent task (not a research result), not one waiting for a flow to take it, not a step of a finished execution (that
// execution's own Continue and Re-run reopen it, and TaskRerun refuses it too), and one of: done, blocked (a Stop leaves it so), cancelled,
// or open again after a failed or held attempt.
export function isRerunnableTask(item: RerunCandidate): boolean {
  return !item.inFinishedExecution && canBeReopened(item);
}

// A step of a finished execution that its execution reopens: the task's page then sends the person there, since its own Continue is refused.
export function isReopenedByExecution(item: RerunCandidate): boolean {
  return item.inFinishedExecution === true && item.flowExecutionId !== null && canBeReopened(item);
}

function canBeReopened(item: ItemRow): boolean {
  return agentIdOf(item.assignee) !== null && item.kind !== "research-result" && !waitsForFlow(item) && (RERUNNABLE.includes(item.status) || hasFailed(item));
}

// A task created for a flow waits until a flow takes it (data.forFlow), blocked or cancelled: a re-run would hand it to its agent
// outside any flow, the bug of 2026-11-15. PowerLoom's TaskRerun refuses it too.
function waitsForFlow(item: ItemRow): boolean {
  const data = (item.data ?? {}) as Record<string, unknown>;

  return typeof data.forFlow === "string" && !item.flowExecutionId;
}

// Open again after a failed run (an attempt counted) or held with a reason (a rate limit, a check that failed).
function hasFailed(item: ItemRow): boolean {
  return item.status === "open" && (item.attempts > 0 || item.heldBy.length > 0);
}

const EDITABLE: string[] = ["open", "blocked", "done"];

// Edit on an agent task (user decision 2026-10-26): its text, whenever no run works on it (TaskEdit decides).
export function isEditableTask(item: ItemRow): boolean {
  return isAgentTask(item) && EDITABLE.includes(item.status);
}

// Stop on an agent task in progress: it ends the run, or frees a task no run is active for (StopTaskEndpoint decides).
export function isStoppableTask(item: ItemRow): boolean {
  return isAgentTask(item) && item.status === "in-progress";
}

const STILL_TO_DO: string[] = ["open", "in-progress", "blocked"];

// A priority is set on an agent task that is still to do, running too (TaskPrioritySetting decides).
export function takesPriority(item: ItemRow): boolean {
  return isAgentTask(item) && STILL_TO_DO.includes(item.status);
}

function isAgentTask(item: ItemRow): boolean {
  return agentIdOf(item.assignee) !== null && item.kind !== "research-result";
}
