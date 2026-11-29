import type { ReactNode } from "react";
import type { PbiFormAppProps } from "./PbiFormAppProps";
import type { TaskFormProps } from "./TaskFormProps";

export interface NewPbiFormProps extends PbiFormAppProps {
  /** What the app's own New task page passes to the task form, which choosing Task opens. */
  task: TaskFormProps;
  /** A new key starts the task form over (Flow: another flow fixes another task type); the typed title and description stay. */
  taskKey?: string;
  /** Opens on Task instead of PBI (Flow: an address naming a flow). */
  startsAsTask?: boolean;
  /** What the app shows above the task form (Flow: its Flow select). */
  taskIntro?: ReactNode;
}
