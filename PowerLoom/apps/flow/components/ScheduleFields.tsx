"use client";

import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";
import { defaultSchedule } from "@powerloom/core/src/schedulePreset";
import { CronPresetFields, NextRuns } from "@powerloom/ui";
import { NEXT_RUNS_SHOWN } from "@/lib/flowSettings";
import { useScheduleZone } from "./PipelineContext";

interface ScheduleFieldsProps {
  schedule: FlowSchedule | null;
  disabled: boolean;
  onChange(schedule: FlowSchedule): void;
}

// The Schedule trigger's one line (user decision 2026-11-29), inline in the trigger's menu: the shared preset fields (read in the vault's
// Work hours zone, which is no setting of the flow: user decision 2026-12-01), and under them the next few times it runs, which shows that "Every 4 hours from 09:00" runs at 09, 13, 17 and 21.
export function ScheduleFields({ schedule, disabled, onChange }: ScheduleFieldsProps) {
  const current = schedule ?? defaultSchedule();
  const zone = useScheduleZone();

  return (
    <>
      <CronPresetFields
        className="mail-filter schedule-fields"
        cron={current.cron}
        disabled={disabled}
        onChange={(cron) => onChange({ ...current, cron })}
      />
      <p className="schedule-next">
        <NextRuns cron={current.cron} timeZone={zone} count={NEXT_RUNS_SHOWN} className="next-runs" />
      </p>
    </>
  );
}
