import type { ReactNode } from "react";
import type { TaskContentValues } from "./TaskContentValues";
import type { TaskTextControl } from "./TaskTextControl";

export interface TaskContentFieldsProps {
  values?: TaskContentValues;
  /** Set: the title and description are the caller's, instead of starting from `values`. */
  text?: TaskTextControl;
  /** The inline problem of each field, by input name (`missingTaskFields`). */
  problems?: Record<string, string>;
  /** The repositories to choose from; none given, no Repositories panel. */
  repos?: string[];
  /** Said under the Repositories heading, e.g. that the rule chose for the person. */
  repoNote?: string;
  settingsHref?: string;
  /** The file types the task takes; none given, no Files panel. */
  accept?: string;
  /** Under Description, over Acceptance criteria. */
  guide?: ReactNode;
  /** The side column's panels over Repositories and under Files. */
  sideTop?: ReactNode;
  sideBottom?: ReactNode;
}
