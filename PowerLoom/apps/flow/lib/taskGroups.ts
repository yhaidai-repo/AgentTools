import { TASK_GROUPS, type TaskGroup } from "@/models/TaskGroup";

const HEADINGS: Record<TaskGroup, string> = { you: "Needs you", working: "Working", waiting: "Waiting", done: "Done", stopped: "Stopped" };

/** The small heading over a group of the All tab. */
export function groupHeading(group: TaskGroup): string {
  return HEADINGS[group];
}

/** The group's place in the list: the database orders by it (taskEntries' `grp`). */
export function groupRank(group: TaskGroup): number {
  return TASK_GROUPS.indexOf(group);
}

/** The group a database rank names. */
export function groupOfRank(rank: number): TaskGroup {
  return TASK_GROUPS[rank];
}
