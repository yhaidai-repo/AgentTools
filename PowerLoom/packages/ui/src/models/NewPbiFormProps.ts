import type { ReactNode } from "react";
import type { Crumb } from "./Crumb";
import type { PbiFormAppProps } from "./PbiFormAppProps";
import type { TaskFormProps } from "./TaskFormProps";

export interface NewPbiFormProps extends PbiFormAppProps {
  /** The list this page sits under, first in its breadcrumb (Management: Backlog; Flow: Tasks). */
  listCrumb: Crumb;
  /** What the app passes to the task form, which choosing Task opens; its PBI picker is the parent's search. */
  task: Omit<TaskFormProps, "searchPbi">;
  /** A new key starts the task form over (Flow: another flow fixes another task type); the typed title and description stay. */
  taskKey?: string;
  /** Opens on Task instead of PBI (Flow: an address naming a flow). */
  startsAsTask?: boolean;
  /** What the app shows under the Item panel while Task is chosen (Flow: its Flow select). */
  taskIntro?: ReactNode;
}
