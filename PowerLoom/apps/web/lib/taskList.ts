import { loadTaskList as loadTaskListOf, type TaskFilter } from "@powerloom/core";
import { getDb } from "./db";

// The task list lives in core (shared with task.list and the Flow app); the page keeps the web's database.
export function loadTaskList(filter: Pick<TaskFilter, "pbi" | "range" | "q">, vault: string) {
  return loadTaskListOf(getDb(), filter, vault);
}
