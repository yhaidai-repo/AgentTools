"use client";

interface ScheduleZoneProps {
  /** The zone saved with the schedule: its times are read there. */
  zone: string;
  /** This browser's zone, when known. */
  browserZone: string | null;
  disabled: boolean;
  onUseBrowserZone(): void;
}

// The zone a schedule's times are read in. It stays as saved, whoever opens the flow; when this browser is elsewhere, one button
// moves the schedule to the browser's zone, so the zone changes only when the user says so.
export function ScheduleZone({ zone, browserZone, disabled, onUseBrowserZone }: ScheduleZoneProps) {
  return (
    <p className="schedule-zone">
      Time zone: {zone}
      {browserZone !== null && browserZone !== zone && <> <button type="button" disabled={disabled} onClick={onUseBrowserZone}>Use {browserZone}</button></>}
    </p>
  );
}
