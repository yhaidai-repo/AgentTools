import type { localItem } from "@powerloom/db";
import { agentIdOf } from "./agentStages";

const RERUNNABLE: string[] = ["done", "blocked"];

type ItemRow = typeof localItem.$inferSelect;

// "Re-run" on a finished agent task (user decision 2026-10-02), or on one that failed and waits for another attempt
// (user request 2026-10-25), is PowerLoom's (TaskRerun); the pages show the button for these.
export function isRerunnableTask(item: ItemRow): boolean {
  return agentIdOf(item.assignee) !== null && item.kind !== "research-result" && !waitsForFlow(item) && (RERUNNABLE.includes(item.status) || hasFailed(item));
}

// A task created for a flow waits, blocked, until a flow takes it (data.forFlow): a re-run would hand it to its agent outside any
// flow, the bug of 2026-11-15. PowerLoom's TaskRerun refuses it too.
function waitsForFlow(item: ItemRow): boolean {
  const data = (item.data ?? {}) as Record<string, unknown>;

  return item.status === "blocked" && typeof data.forFlow === "string" && !item.flowExecutionId;
}

// Open again after a failed run (an attempt counted) or held with a reason (a rate limit, a check that failed).
function hasFailed(item: ItemRow): boolean {
  return item.status === "open" && (item.attempts > 0 || item.heldBy.length > 0);
}

const EDITABLE: string[] = ["open", "blocked", "done"];

// Edit on an agent task (user decision 2026-10-26): its text, whenever no run works on it (TaskEdit decides).
export function isEditableTask(item: ItemRow): boolean {
  return agentIdOf(item.assignee) !== null && item.kind !== "research-result" && EDITABLE.includes(item.status);
}
