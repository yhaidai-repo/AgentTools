"use client";

import { CronText } from "../components/CronText";
import type { TaskSchedulePanelProps } from "../models/TaskSchedulePanelProps";
import { CronPresetFields } from "../schedule/CronPresetFields";

const ONCE_NOW = "Once, now";

// The task form's Schedule (user decision 2026-11-29): the presets of Flow's Schedule trigger, and Custom for a raw cron. A
// task schedule's times are read in UTC, so the time says so and the words under it give the viewer's own clock; the cron posts
// as `cron`, empty for one task now. No floor on how often it ticks: a tick creates a task only while none of its tasks still waits.
export function TaskSchedulePanel({ cron, onCron, isEditing, enabled }: TaskSchedulePanelProps) {
  const hasCron = cron.trim() !== "";
  const isScheduled = isEditing || hasCron;

  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Schedule <small>{isEditing ? "creates this task on each tick" : "creates this task on each tick, none while the last one still waits"}</small></span>
      <input type="hidden" name="cron" value={cron} />
      <CronPresetFields className="schedule-fields" cron={cron} onChange={onCron} offLabel={isEditing ? undefined : ONCE_NOW} clock="UTC" />
      {hasCron && <span className="cron-words"><CronText cron={cron.trim()} zoneNote=" your time" /></span>}
      {isScheduled && <label className="inline"><input type="checkbox" name="enabled" defaultChecked={enabled} />Enabled (off = only &quot;Run now&quot;)</label>}
    </div>
  );
}
