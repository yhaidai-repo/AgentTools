"use client";

import { scheduleSummary, zoneSuffix } from "@powerloom/core/src/schedulePreset";
import { useBrowserTimeZone } from "./useBrowserTimeZone";

const UTC = "UTC";

// A schedule in words, as the Schedule trigger's pill and the task form say it, naming the time zone only when this browser is elsewhere
// (a schedule saved before zones is read in UTC).
export function ScheduleWords({ cron, timeZone }: { cron: string; timeZone: string | null }) {
  const browserZone = useBrowserTimeZone();

  return <>{scheduleSummary(cron)}{zoneSuffix(timeZone ?? UTC, browserZone)}</>;
}
