"use client";

import { scheduleSummary } from "@powerloom/core/src/schedulePreset";

// A schedule in words, as the Schedule trigger's pill and the task form say it: "Every day at 09:00", no zone named (the times are the
// user's own: the vault's Work hours zone).
export function ScheduleWords({ cron }: { cron: string }) {
  return <>{scheduleSummary(cron)}</>;
}
