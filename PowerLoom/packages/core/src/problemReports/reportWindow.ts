import type { ReportedRunRow } from "../models/ReportedRunRow";
import type { ReportWindow } from "../models/ReportWindow";

const DAY_MS = 24 * 60 * 60 * 1000;
// An error logged just before a run started (its dispatch) or just after it ended (its follow-up) is still about it.
const MARGIN_MS = 15 * 60 * 1000;

/** When the reported runs ran, with a margin on both sides; the last day when the report names none. */
export function reportWindow(runs: ReportedRunRow[], now: Date): ReportWindow {
  if (runs.length === 0) {
    return { from: new Date(now.getTime() - DAY_MS), to: now };
  }

  const firstStart = Math.min(...runs.map((run) => run.startedAt.getTime()));
  const lastEnd = Math.max(...runs.map((run) => (run.endedAt ?? now).getTime()));

  return { from: new Date(firstStart - MARGIN_MS), to: new Date(Math.min(now.getTime(), lastEnd + MARGIN_MS)) };
}
