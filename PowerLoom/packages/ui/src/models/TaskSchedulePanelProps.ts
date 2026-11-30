export interface TaskSchedulePanelProps {
  cron: string;
  onCron: (cron: string) => void;
  /** The zone the cron is read in: the vault's Work hours zone, which only the next runs are worked out in (never shown or chosen here). */
  scheduleZone: string;
  /** Editing a saved schedule: it always has a cron, so "Once, now" is no choice. */
  isEditing: boolean;
  enabled: boolean;
}
