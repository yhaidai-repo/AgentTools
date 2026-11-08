import { loadTaskList as loadTaskListOf, type TaskFilter, type TaskRow } from "@powerloom/core";
import { getDb } from "./db";

export type { TaskRow };

// The Tasks page's rows (core's loadTaskList with Flow's database). `from` replaces the period's start: an execution's
// tasks list from its own start.
export function loadTaskList(filter: Pick<TaskFilter, "pbi" | "range" | "flowId" | "executionId" | "flowRunsOnly">, vault: string, from?: Date): Promise<TaskRow[]> {
  return loadTaskListOf(getDb(), filter, vault, from);
}
