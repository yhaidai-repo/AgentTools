import { nextRuns } from "./cronNextRuns";
import { nextRunsText } from "./nextRunsText";

const UTC = "UTC";

/** "Next: Tue 09:00" for a schedule's cron (read in `timeZone`, the zone of its vault; UTC for an agent's cron without one), on the viewer's clock; empty when the cron never runs or can't be read. */
export function scheduleNextText(cron: string, timeZone: string | null, count: number, viewerZone: string, now: Date): string {
  return nextRunsText(nextRuns(cron, now, timeZone ?? UTC, count), viewerZone, now);
}
