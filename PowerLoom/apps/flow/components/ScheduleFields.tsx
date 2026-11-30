"use client";

import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";
import { defaultSchedule } from "@powerloom/core/src/schedulePreset";
import { CronPresetFields, NextRuns } from "@powerloom/ui";
import { NEXT_RUNS_SHOWN } from "@/lib/flowSettings";

interface ScheduleFieldsProps {
  schedule: FlowSchedule | null;
  disabled: boolean;
  /** The schedule differs from the saved one: the flow keeps running by the saved one until it is saved. */
  isUnsaved: boolean;
  onChange(schedule: FlowSchedule): void;
}

// The Schedule trigger's one line (user decision 2026-11-29), inline in the trigger's menu: the shared preset fields, with the time zone
// saved with the schedule (this browser's when the schedule was made; it changes only when the user picks another), and under them
// the next few times it runs (user request 2026-11-30), which shows that "Every 4 hours from 09:00" runs at 09, 13, 17 and 21, and
// whether the change applies yet.
export function ScheduleFields({ schedule, disabled, isUnsaved, onChange }: ScheduleFieldsProps) {
  const current = schedule ?? defaultSchedule();

  return (
    <>
      <CronPresetFields
        className="mail-filter schedule-fields"
        cron={current.cron}
        zone={current.timeZone}
        disabled={disabled}
        onChange={(cron) => onChange({ ...current, cron })}
        onZone={(timeZone) => onChange({ ...current, timeZone })}
      />
      <p className="schedule-next">
        <NextRuns cron={current.cron} timeZone={current.timeZone} count={NEXT_RUNS_SHOWN} className="next-runs" />
        {isUnsaved && <span className="schedule-unsaved">Not saved yet: it applies when you save the flow.</span>}
      </p>
    </>
  );
}
