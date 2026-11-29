"use client";

import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";
import { defaultSchedule } from "@powerloom/core/src/schedulePreset";
import { CronPresetFields } from "@powerloom/ui";

interface ScheduleFieldsProps {
  schedule: FlowSchedule | null;
  disabled: boolean;
  onChange(schedule: FlowSchedule): void;
}

// The Schedule trigger's one line (user decision 2026-11-29), inline in the trigger's menu: the shared preset fields, with the time zone
// saved with the schedule (this browser's when the schedule was made; it changes only when the user picks another).
export function ScheduleFields({ schedule, disabled, onChange }: ScheduleFieldsProps) {
  const current = schedule ?? defaultSchedule();

  return (
    <CronPresetFields
      className="mail-filter schedule-fields"
      cron={current.cron}
      zone={current.timeZone}
      disabled={disabled}
      onChange={(cron) => onChange({ ...current, cron })}
      onZone={(timeZone) => onChange({ ...current, timeZone })}
    />
  );
}
