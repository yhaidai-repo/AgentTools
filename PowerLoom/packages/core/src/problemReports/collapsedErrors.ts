import type { LogEntryRow } from "../models/LogEntryRow";
import type { ReportedSubjects } from "../models/ReportedSubjects";

// The log merges repeats per task and by their numbers only; a message envelope's id or a hex hash still made each
// hourly failure of one sync its own entry (a report of 2026-12-02 carried twenty of them).
const NUMBER_OR_ID = /[0-9a-f]*\d[0-9a-f]*/gi;

/** The errors that aren't about the reported runs or tasks, repeats merged into their newest entry, newest first. */
export function otherErrors(rows: LogEntryRow[], reported: ReportedSubjects, limit: number): LogEntryRow[] {
  const others = rows.filter((row) => !isAboutReported(row, reported));

  return collapsedErrors(others).slice(0, limit);
}

/** Repeats (the same service, level and message but its numbers and ids) as one entry with their summed count. */
export function collapsedErrors(newestFirst: LogEntryRow[]): LogEntryRow[] {
  const merged = new Map<string, LogEntryRow>();

  for (const row of newestFirst) {
    const key = repeatKey(row);

    merged.set(key, mergedRow(merged.get(key), row));
  }

  return [...merged.values()];
}

function isAboutReported(row: LogEntryRow, reported: ReportedSubjects): boolean {
  return (row.runId !== null && reported.runIds.has(row.runId)) || (row.taskId !== null && reported.taskIds.has(row.taskId));
}

function repeatKey(row: LogEntryRow): string {
  return [row.service, row.level, row.message.replace(NUMBER_OR_ID, "#")].join("|");
}

function mergedRow(newer: LogEntryRow | undefined, row: LogEntryRow): LogEntryRow {
  if (!newer) {
    return row;
  }

  return { ...newer, count: newer.count + row.count, firstAt: row.firstAt < newer.firstAt ? row.firstAt : newer.firstAt };
}
