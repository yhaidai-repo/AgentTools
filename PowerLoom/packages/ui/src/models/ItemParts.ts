import type { ComponentType, ReactNode } from "react";
import type { TaskButtonProps } from "./TaskButtonProps";

// What a task's page takes from the app that shows it: the buttons that hold the app's own actions and dialogs, the file
// types its upload fields accept, and the pieces only that app has.
export interface ItemParts {
  /** Entries of the header's ⋯ menu (Re-run and Start over): drawn with `inMenu`. */
  RerunButton: ComponentType<TaskButtonProps>;
  /** An entry of the header's ⋯ menu. */
  CancelButton: ComponentType<TaskButtonProps>;
  /** An entry of the header's ⋯ menu. */
  DeleteButton: ComponentType<TaskButtonProps>;
  /** The header's Stop, for a task in progress. */
  StopButton: ComponentType<TaskButtonProps>;
  /** The upload fields' accept attribute. */
  accept: string;
  /** Beside Re-run: the web app's "Continue with <agent>". */
  continueAction?: ReactNode;
  /** The web app's run watcher, which refreshes the page once when a run starts or ends. */
  watch?: ReactNode;
  /** The web app's links to the browser recordings of the task's runs (TaskRecordings); only that app can read them. */
  recordings?: ReactNode;
}
