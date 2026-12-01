// What an app's Continue, Re-run or Stop button for a task takes: the task's PBI (null for a task without one) and its id.
export interface TaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** Draws the button as entries of a ⋯ menu (Continue and Re-run). */
  inMenu?: boolean;
  /** Draws Continue as the filled button (a run's header). */
  isPrimary?: boolean;
}
