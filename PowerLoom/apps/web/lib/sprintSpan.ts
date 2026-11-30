import type { CurrentSprintDates } from "@powerloom/core";
import type { SprintSummary } from "@/models/SprintSummary";
import { formatDaySpan } from "./format";

/** The first and last day (YYYY-MM-DD) a sprint covers: its real dates when ADO's current iteration is this sprint and has both, else the days it was snapshotted. */
export function sprintDays(sprint: SprintSummary, current: CurrentSprintDates | null): { first: string; last: string } {
  const isCurrent = current !== null && current.path === sprint.iterationPath;

  return { first: (isCurrent ? current.start : null) ?? sprint.firstDay, last: (isCurrent ? current.finish : null) ?? sprint.lastDay };
}

/** "Nov 30 – Dec 13": the sprint's days for the picker. */
export function sprintSpanLabel(sprint: SprintSummary, current: CurrentSprintDates | null): string {
  const { first, last } = sprintDays(sprint, current);

  return formatDaySpan(first, last);
}

/** The time the sprint's agent runs are counted in: from the sprint's first day to the end of its last. */
export function sprintRunWindow(sprint: SprintSummary, current: CurrentSprintDates | null): { from: Date; to: Date } {
  const { first, last } = sprintDays(sprint, current);
  const to = new Date(last);

  to.setUTCDate(to.getUTCDate() + 1);

  return { from: new Date(first), to };
}
