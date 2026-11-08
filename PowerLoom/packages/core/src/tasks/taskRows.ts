import type { TaskBucket } from "../models/TaskBucket";
import type { TaskFilter } from "../models/TaskFilter";
import type { TaskRow } from "../models/TaskRow";
import { taskBucket } from "./taskLooks";

// What waits on you comes first, then the latest change (user decision 2026-10-18); the query already sorts by change.
export function sortTasks(rows: TaskRow[]): TaskRow[] {
  return [...rows].sort((a, b) => Number(taskBucket(b) === "you") - Number(taskBucket(a) === "you"));
}

export function matchesTask(row: TaskRow, filter: Pick<TaskFilter, "kind" | "status">): boolean {
  return (filter.kind === "" || row.kind === filter.kind) && (filter.status === "all" || taskBucket(row) === filter.status);
}

export function countBy(rows: TaskRow[], key: (row: TaskRow) => string): Map<string, number> {
  const counts = new Map<string, number>();

  for (const row of rows) {
    counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  }

  return counts;
}

export function bucketOf(row: TaskRow): TaskBucket {
  return taskBucket(row);
}
