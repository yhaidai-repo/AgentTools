import { TASK_PILLS, type TaskPill } from "@/models/TaskPill";

/** The pill the address asks for; All without one. The entries a pill keeps are chosen by the query (taskEntries), so the page shows every row it counts. */
export function taskPillOf(status: string | undefined): TaskPill {
  return TASK_PILLS.find((pill) => pill === status) ?? "all";
}
