import type { WorkTotals } from "../models/WorkTotals";
import { formatDuration } from "./format";

// What the Agent time tile counts, and what the provider reported for the same runs.
export function agentTimeHint(totals: Pick<WorkTotals, "workingMs">): string {
  return `Wall-clock time of the runs; a running run counts to now. The provider reported ${formatDuration(totals.workingMs)} of working time.`;
}
