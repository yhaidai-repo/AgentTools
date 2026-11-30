// What an app's Continue, Re-run, Cancel, Delete or Stop button for a task takes: the task's PBI (null for a task without one) and its id.
export interface TaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** Draws the button as an entry of a ⋯ menu (Cancel and Delete). */
  inMenu?: boolean;
  /** Draws Continue and Re-run as buttons of a task's header, next to its chat button. */
  inHeader?: boolean;
  /** Draws Continue as the filled button (a run's or a blocked task's header). */
  isPrimary?: boolean;
}
