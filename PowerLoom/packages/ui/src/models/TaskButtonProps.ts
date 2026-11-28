// What an app's Re-run or Stop button for a task takes: the task's PBI (null for a task without one) and its id.
export interface TaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** Draws the button as entries of a ⋯ menu (Re-run and Start over). */
  inMenu?: boolean;
  /** Draws Re-run as the filled button (a run's header). */
  isPrimary?: boolean;
}
