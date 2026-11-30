"use client";

import { scheduleSummary } from "@powerloom/core/src/schedulePreset";
import type { TaskSchedulePanelProps } from "../models/TaskSchedulePanelProps";
import { CronPresetFields } from "../schedule/CronPresetFields";
import { NextRuns } from "../schedule/NextRuns";

const ONCE_NOW = "Once, now";

// The task form's Schedule (user decision 2026-11-29): the presets of Flow's Schedule trigger, and Custom for a raw cron, read in the
// vault's Work hours zone (user decision 2026-12-01: no zone is asked for or shown here). The cron posts as `cron`; it is empty for one task now. A tick creates a task only while none of its tasks still waits, and a save may not tick more often than
// every 15 minutes, as for a flow.
export function TaskSchedulePanel({ cron, onCron, scheduleZone, isEditing, enabled }: TaskSchedulePanelProps) {
  const hasCron = cron.trim() !== "";
  const isScheduled = isEditing || hasCron;

  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Schedule <small>{isEditing ? "creates this task on each tick" : "creates this task on each tick, none while the last one still waits"}</small></span>
      <input type="hidden" name="cron" value={cron} />
      <CronPresetFields className="schedule-fields" cron={cron} onChange={onCron} offLabel={isEditing ? undefined : ONCE_NOW} />
      {hasCron && <span className="cron-words">{scheduleSummary(cron)}</span>}
      {hasCron && <NextRuns cron={cron} timeZone={scheduleZone} count={3} className="cron-words next-runs" />}
      {isScheduled && <label className="inline"><input type="checkbox" name="enabled" defaultChecked={enabled} />Enabled (off = only &quot;Run now&quot;)</label>}
    </div>
  );
}
