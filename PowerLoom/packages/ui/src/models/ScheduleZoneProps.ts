import type { TimeZoneChoice } from "./TimeZoneChoice";

export interface ScheduleZoneProps {
  /** The zone saved with the schedule: its times are read there. */
  zone: string;
  /** Every zone the select offers (the saved one included). */
  choices: readonly TimeZoneChoice[];
  /** This browser's zone, when known. */
  browserZone: string | null;
  disabled: boolean;
  onChange(zone: string): void;
}
