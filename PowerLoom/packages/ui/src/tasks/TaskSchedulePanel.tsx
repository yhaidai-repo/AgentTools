"use client";

import { useState } from "react";
import { zonedScheduleSummary } from "@powerloom/core/src/schedulePreset";
import type { TaskSchedulePanelProps } from "../models/TaskSchedulePanelProps";
import { CronPresetFields } from "../schedule/CronPresetFields";
import { NextRuns } from "../schedule/NextRuns";
import { useBrowserTimeZone } from "../schedule/useBrowserTimeZone";

const ONCE_NOW = "Once, now";

// The task form's Schedule (user decision 2026-11-29): the presets of Flow's Schedule trigger, and Custom for a raw cron, read in a time
// zone like a flow's (this browser's for a new schedule, the saved one for an edit). The cron and the zone post as `cron` and `timeZone`;
// the cron is empty for one task now. A tick creates a task only while none of its tasks still waits, and a save may not tick more often than
// every 15 minutes, as for a flow.
export function TaskSchedulePanel({ cron, onCron, timeZone, isEditing, enabled }: TaskSchedulePanelProps) {
  const [chosenZone, setChosenZone] = useState(timeZone);
  const browserZone = useBrowserTimeZone();
  const zone = chosenZone || browserZone;
  const hasCron = cron.trim() !== "";
  const isScheduled = isEditing || hasCron;

  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Schedule <small>{isEditing ? "creates this task on each tick" : "creates this task on each tick, none while the last one still waits"}</small></span>
      <input type="hidden" name="cron" value={cron} />
      {hasCron && <input type="hidden" name="timeZone" value={zone ?? ""} />}
      <CronPresetFields className="schedule-fields" cron={cron} onChange={onCron} offLabel={isEditing ? undefined : ONCE_NOW} zone={zone ?? undefined} onZone={setChosenZone} />
      {hasCron && <span className="cron-words">{zonedScheduleSummary(cron, zone ?? "", browserZone)}</span>}
      {hasCron && <NextRuns cron={cron} timeZone={zone ?? null} count={3} className="cron-words next-runs" />}
      {isScheduled && <label className="inline"><input type="checkbox" name="enabled" defaultChecked={enabled} />Enabled (off = only &quot;Run now&quot;)</label>}
    </div>
  );
}
