import type { ExecutionRow } from "@/models/ExecutionRow";

/** The time a row shows: the finish of a finished execution, the last activity of a running one, else the start. */
export function executionTimeOf(row: Pick<ExecutionRow, "startedAt" | "finishedAt" | "lastActivityAt">): string {
  return row.finishedAt ?? row.lastActivityAt ?? row.startedAt;
}
