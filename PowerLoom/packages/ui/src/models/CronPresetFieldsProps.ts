export interface CronPresetFieldsProps {
  cron: string;
  onChange: (cron: string) => void;
  /** The group's class: the host's own styling of the fields. */
  className: string;
  disabled?: boolean;
  /** Set: a first choice with this label that means no schedule, an empty cron. */
  offLabel?: string;
  /** The IANA zone the times are read in; with `onZone`, the fields end with the zone select. */
  zone?: string;
  onZone?: (zone: string) => void;
}
