import { loadTaskList as loadTaskListOf, type TaskFilter, type TaskRow } from "@powerloom/core";
import { getDb } from "./db";

export type { TaskRow };

// The Tasks page's rows (core's loadTaskList with Flow's database).
export function loadTaskList(filter: Pick<TaskFilter, "pbi" | "range" | "flowId" | "executionId" | "flowRunsOnly">, vault: string): Promise<TaskRow[]> {
  return loadTaskListOf(getDb(), filter, vault);
}
