"use client";

import { useState } from "react";
import type { FlowSchedule } from "@powerloom/db/src/models/FlowTrigger";
import { cronOf, DAY_NAMES, defaultSchedule, formOf, HOUR_STEPS, isFiveFields, REPEAT_LABELS, REPEATS, type ScheduleForm, type ScheduleRepeat } from "@/lib/schedulePreset";
import { ScheduleZone } from "./ScheduleZone";
import { useBrowserTimeZone } from "./useBrowserTimeZone";

interface ScheduleFieldsProps {
  schedule: FlowSchedule | null;
  disabled: boolean;
  onChange(schedule: FlowSchedule): void;
}

// The Schedule trigger's one line (user decision 2026-11-29), inline in the trigger's menu: how often, and at what time on the wall
// clock of the time zone saved with it (this browser's when the schedule was made; it changes only by the button under the line).
// Custom shows the raw cron for those who want it; it stays Custom while it is edited, even when what was typed happens to equal a preset.
export function ScheduleFields({ schedule, disabled, onChange }: ScheduleFieldsProps) {
  const current = schedule ?? defaultSchedule();
  const form = formOf(current.cron);
  const browserZone = useBrowserTimeZone();
  const [isCustom, setCustom] = useState(form.repeat === "custom");
  const shown: ScheduleForm = isCustom ? { ...form, repeat: "custom" } : form;
  const change = (changes: Partial<ScheduleForm>) => onChange({ cron: cronOf({ ...shown, ...changes }), timeZone: current.timeZone });
  const chooseRepeat = (repeat: ScheduleRepeat) => {
    setCustom(repeat === "custom");
    change({ repeat, cron: cronOf(shown) });
  };

  return (
    <div className="mail-filter" role="group" aria-label="Schedule">
      <label>
        <span>Repeat</span>
        <select value={shown.repeat} disabled={disabled} onChange={(event) => chooseRepeat(event.target.value as ScheduleRepeat)}>
          {REPEATS.map((repeat) => <option key={repeat} value={repeat}>{REPEAT_LABELS[repeat]}</option>)}
        </select>
      </label>
      {shown.repeat === "weekly" && (
        <label>
          <span>On</span>
          <select value={shown.day} disabled={disabled} onChange={(event) => change({ day: Number(event.target.value) })}>
            {DAY_NAMES.map((name, day) => <option key={name} value={day}>{name}</option>)}
          </select>
        </label>
      )}
      {shown.repeat === "hours" && (
        <label>
          <span>Every</span>
          <select value={shown.hours} disabled={disabled} onChange={(event) => change({ hours: Number(event.target.value) })}>
            {HOUR_STEPS.map((hours) => <option key={hours} value={hours}>{hours === 1 ? "hour" : `${hours} hours`}</option>)}
          </select>
        </label>
      )}
      {hasTime(shown.repeat) && (
        <label>
          <span>{shown.repeat === "hours" ? "Starting at" : "At"}</span>
          <input type="time" value={shown.time} disabled={disabled} onChange={(event) => change({ time: event.target.value })} />
        </label>
      )}
      {shown.repeat === "custom" && (
        <label>
          <span>Cron</span>
          <input value={current.cron} disabled={disabled} placeholder="0 9 * * 1-5" spellCheck={false} onChange={(event) => change({ cron: event.target.value })} />
        </label>
      )}
      {needsFiveFields(shown, current) ? <p className="mail-filter-hint">Five fields: minute hour day month weekday.</p> : <ScheduleZone zone={current.timeZone} browserZone={browserZone} disabled={disabled} onUseBrowserZone={() => onChange({ ...current, timeZone: browserZone ?? current.timeZone })} />}
    </div>
  );
}

function hasTime(repeat: ScheduleRepeat): boolean {
  return repeat === "daily" || repeat === "weekdays" || repeat === "weekly" || repeat === "hours";
}

// A custom cron that is not five fields yet says so before the save refuses it.
function needsFiveFields(form: ScheduleForm, schedule: FlowSchedule): boolean {
  return form.repeat === "custom" && !isFiveFields(schedule.cron);
}
