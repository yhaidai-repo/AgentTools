"use client";

import { zonedScheduleSummary } from "@powerloom/core/src/schedulePreset";
import { useBrowserTimeZone } from "./useBrowserTimeZone";

const UTC = "UTC";

// A schedule in words, as the Schedule trigger's pill and the task form say it, its times labelled "(your time)" or with their zone
// (a schedule saved before zones is read in UTC).
export function ScheduleWords({ cron, timeZone }: { cron: string; timeZone: string | null }) {
  const browserZone = useBrowserTimeZone();

  return <>{zonedScheduleSummary(cron, timeZone ?? UTC, browserZone)}</>;
}
