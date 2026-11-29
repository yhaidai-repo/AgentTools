import type { TimeZoneChoice } from "./TimeZoneChoice";

export interface TimeZoneSelectProps {
  value: string;
  choices: readonly TimeZoneChoice[];
  onChange(zone: string): void;
  /** Posted with a form when set. */
  name?: string;
  disabled?: boolean;
  required?: boolean;
}
