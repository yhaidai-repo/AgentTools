import type { ReactNode } from "react";

export interface CronPresetFieldsProps {
  cron: string;
  onChange: (cron: string) => void;
  /** The group's class: the host's own styling of the fields. */
  className: string;
  disabled?: boolean;
  /** Set: a first choice with this label that means no schedule, an empty cron. */
  offLabel?: string;
  /** The clock the times are read on, named in the time label; left out where the host names it itself. */
  clock?: string;
  /** Shown under the fields while the cron is valid (Flow: the time zone line). */
  children?: ReactNode;
}
