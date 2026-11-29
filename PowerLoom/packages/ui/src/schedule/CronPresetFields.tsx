"use client";

import { useMemo, useState } from "react";
import { cronOf, DAY_NAMES, DEFAULT_CRON, formOf, HOUR_STEPS, REPEAT_LABELS, REPEATS, scheduleProblem, type ScheduleForm, type ScheduleRepeat } from "@powerloom/core/src/schedulePreset";
import { timeZoneChoices } from "../lib/timeZones";
import type { CronPresetFieldsProps } from "../models/CronPresetFieldsProps";
import { ScheduleZone } from "./ScheduleZone";
import { useBrowserTimeZone } from "./useBrowserTimeZone";

const OFF = "off";

// A schedule's one line (user decision 2026-11-29), shared by Flow's Schedule trigger and the task form's Schedule: how often, at what
// time, and the time zone those times are read in. Custom shows the raw cron for those who want it; it stays Custom while it is edited,
// even when what was typed happens to equal a preset, and says as it is typed when the cron is not one the server would take.
export function CronPresetFields({ cron, onChange, className, disabled = false, offLabel, zone, onZone }: CronPresetFieldsProps) {
  const [isOff, setOff] = useState(offLabel !== undefined && cron.trim() === "");
  const [isCustom, setCustom] = useState(!isOff && formOf(cron).repeat === "custom");
  const form = formOf(cron.trim() === "" ? DEFAULT_CRON : cron);
  const shown: ScheduleForm = isCustom ? { ...form, repeat: "custom" } : form;
  const repeat = isOff ? OFF : shown.repeat;
  const problem = repeat === "custom" ? scheduleProblem(cron) : null;
  const change = (changes: Partial<ScheduleForm>) => onChange(cronOf({ ...shown, ...changes }));

  function chooseRepeat(choice: string) {
    setOff(choice === OFF);
    setCustom(choice === "custom");
    onChange(choice === OFF ? "" : cronOf({ ...shown, repeat: choice as ScheduleRepeat, cron: cronOf(shown) }));
  }

  return (
    <div className={className} role="group" aria-label="Schedule">
      <label>
        <span>Repeat</span>
        <select value={repeat} disabled={disabled} onChange={(event) => chooseRepeat(event.target.value)}>
          {offLabel !== undefined && <option value={OFF}>{offLabel}</option>}
          {REPEATS.map((preset) => <option key={preset} value={preset}>{REPEAT_LABELS[preset]}</option>)}
        </select>
      </label>
      {repeat === "weekly" && (
        <label>
          <span>On</span>
          <select value={shown.day} disabled={disabled} onChange={(event) => change({ day: Number(event.target.value) })}>
            {DAY_NAMES.map((name, day) => <option key={name} value={day}>{name}</option>)}
          </select>
        </label>
      )}
      {repeat === "hours" && (
        <label>
          <span>Every</span>
          <select value={shown.hours} disabled={disabled} onChange={(event) => change({ hours: Number(event.target.value) })}>
            {HOUR_STEPS.map((hours) => <option key={hours} value={hours}>{hours === 1 ? "hour" : `${hours} hours`}</option>)}
          </select>
        </label>
      )}
      {hasTime(repeat) && (
        <label>
          <span>{repeat === "hours" ? "Starting at" : "At"}</span>
          <input type="time" value={shown.time} disabled={disabled} onChange={(event) => change({ time: event.target.value })} />
        </label>
      )}
      {repeat === "custom" && (
        <label>
          <span>Cron</span>
          <input value={cron} disabled={disabled} placeholder="0 9 * * 1-5" spellCheck={false} aria-invalid={problem !== null} onChange={(event) => onChange(event.target.value)} />
        </label>
      )}
      {problem !== null && <p className="mail-filter-hint" role="alert">{problem}</p>}
      {!isOff && zone !== undefined && onZone !== undefined && <ZoneSelect zone={zone} disabled={disabled} onZone={onZone} />}
    </div>
  );
}

function ZoneSelect({ zone, disabled, onZone }: { zone: string; disabled: boolean; onZone: (zone: string) => void }) {
  const choices = useMemo(() => timeZoneChoices(new Date(), zone), [zone]);
  const browserZone = useBrowserTimeZone();

  return <ScheduleZone zone={zone} choices={choices} browserZone={browserZone} disabled={disabled} onChange={onZone} />;
}

function hasTime(repeat: ScheduleRepeat | typeof OFF): boolean {
  return repeat === "daily" || repeat === "weekdays" || repeat === "weekly" || repeat === "hours";
}
