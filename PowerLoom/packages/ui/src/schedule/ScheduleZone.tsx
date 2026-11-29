"use client";

import { TimeZoneSelect } from "../components/TimeZoneSelect";
import { currentZoneName } from "../lib/timeZones";
import type { TimeZoneChoice } from "../models/TimeZoneChoice";

interface ScheduleZoneProps {
  /** The zone saved with the schedule: its times are read there. */
  zone: string;
  /** Every zone the select offers (the saved one included). */
  choices: readonly TimeZoneChoice[];
  /** This browser's zone, when known. */
  browserZone: string | null;
  disabled: boolean;
  onChange(zone: string): void;
}

// The zone a schedule's times are read in, picked with the select the work hours use. It stays as saved, whoever opens the flow; when this
// browser is elsewhere, one button moves the schedule to the browser's zone, so the zone changes only when the user says so.
export function ScheduleZone({ zone, choices, browserZone, disabled, onChange }: ScheduleZoneProps) {
  const browserChoice = browserZone === null ? null : currentZoneName(browserZone);

  return (
    <div className="schedule-zone">
      <label>
        <span>Time zone</span>
        <TimeZoneSelect value={currentZoneName(zone)} choices={choices} disabled={disabled} onChange={onChange} />
      </label>
      {browserChoice !== null && browserChoice !== currentZoneName(zone) && <button type="button" disabled={disabled} onClick={() => onChange(browserChoice)}>Use {browserChoice}</button>}
    </div>
  );
}
