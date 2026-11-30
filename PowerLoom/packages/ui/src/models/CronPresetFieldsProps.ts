export interface CronPresetFieldsProps {
  cron: string;
  onChange: (cron: string) => void;
  /** The group's class: the host's own styling of the fields. */
  className: string;
  disabled?: boolean;
  /** Set: a first choice with this label that means no schedule, an empty cron. */
  offLabel?: string;
}
