"use client";

import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";
import { defaultSchedule } from "@powerloom/core/src/schedulePreset";
import { CronPresetFields } from "@powerloom/ui";
import { ScheduleZone } from "./ScheduleZone";
import { useBrowserTimeZone } from "./useBrowserTimeZone";

interface ScheduleFieldsProps {
  schedule: FlowSchedule | null;
  disabled: boolean;
  onChange(schedule: FlowSchedule): void;
}

// The Schedule trigger's one line (user decision 2026-11-29), inline in the trigger's menu: the shared preset fields, then the
// time zone saved with the schedule (this browser's when the schedule was made; it changes only by the button under the line).
export function ScheduleFields({ schedule, disabled, onChange }: ScheduleFieldsProps) {
  const current = schedule ?? defaultSchedule();
  const browserZone = useBrowserTimeZone();

  return (
    <CronPresetFields className="mail-filter" cron={current.cron} disabled={disabled} onChange={(cron) => onChange({ cron, timeZone: current.timeZone })}>
      <ScheduleZone zone={current.timeZone} browserZone={browserZone} disabled={disabled} onUseBrowserZone={() => onChange({ ...current, timeZone: browserZone ?? current.timeZone })} />
    </CronPresetFields>
  );
}
