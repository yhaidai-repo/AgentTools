export interface TaskSchedulePanelProps {
  cron: string;
  onCron: (cron: string) => void;
  /** Editing a saved schedule: it always has a cron, so "Once, now" is no choice. */
  isEditing: boolean;
  enabled: boolean;
}
