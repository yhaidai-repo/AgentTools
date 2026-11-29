export interface TaskSchedulePanelProps {
  cron: string;
  onCron: (cron: string) => void;
  /** The zone a saved schedule's cron is read in; empty for a new one, which is read in this browser's zone. */
  timeZone: string;
  /** Editing a saved schedule: it always has a cron, so "Once, now" is no choice. */
  isEditing: boolean;
  enabled: boolean;
}
