import { isHumanWork } from "@powerloom/core/src/tasks/taskLooks";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { ExecutionStatusLike } from "@/models/ExecutionStatusLike";
import type { TaskBlockTask } from "@/models/TaskBlockTask";

const OPEN_STATUSES = ["open", "in-progress"];

/** The pill of a finished execution that is in For you only for its open findings ("waits for you · 1 finding"); null for every other execution. */
export function findingOnlyBadge(execution: ExecutionStatusLike, tasks: readonly TaskBlockTask[]): ExecutionBadge | null {
  const open = tasks.filter((task) => isHumanWork(task) && OPEN_STATUSES.includes(task.status));
  const findings = open.filter((task) => task.kind === "finding");

  if (execution.status === "running" || findings.length === 0 || findings.length < open.length) {
    return null;
  }

  return { tone: "waits", label: `waits for you · ${findings.length} ${findings.length === 1 ? "finding" : "findings"}` };
}
