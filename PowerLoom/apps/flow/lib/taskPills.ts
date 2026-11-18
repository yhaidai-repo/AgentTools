import { TASK_PILLS, type TaskPill } from "@/models/TaskPill";

/**
 * The pill the address asks for. Without one, For you opens the page; a scope (one flow or execution) asks to see its tasks,
 * so All does. A pill the address names is kept. The entries a pill keeps are chosen by the query (taskEntries), so the page shows every row it counts.
 */
export function taskPillOf(status: string | undefined, isScoped = false): TaskPill {
  const asked = TASK_PILLS.find((pill) => pill === status);

  return asked ?? (isScoped ? "all" : "you");
}
