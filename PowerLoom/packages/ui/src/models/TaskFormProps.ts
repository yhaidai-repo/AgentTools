import type { ModelPicker, TaskFormValues } from "@powerloom/core";
import type { ReactNode } from "react";
import type { TaskActionResult } from "./TaskActionResult";
import type { TaskTextControl } from "./TaskTextControl";

export interface TaskFormProps {
  /** The app's server action that creates the task (or saves the schedule); a refusal hands back what was typed. */
  action: (previous: TaskActionResult | null, form: FormData) => Promise<TaskActionResult>;
  values: TaskFormValues;
  types: string[];
  /** Set: the type pills show only this type, chosen and read-only. */
  fixedType?: string;
  customTypes?: string[];
  repos: string[];
  /** Where the Repositories panel's "turn them on" link goes; the app's own /settings when unset. */
  settingsHref?: string;
  accept?: string;
  cancelHref: string;
  /** The Schedule panel: a cron makes the form save a schedule instead of one task. */
  showSchedule: boolean;
  /** One line shown where the Schedule panel would be when `showSchedule` is off: where the schedule is set instead (Flow's New item with a flow points to the flow's Schedule trigger). */
  scheduleNote?: { text: string; href: string };
  /** What the submit button says for one task, by what Create does there; "Create" when unset. */
  submitLabel?: string;
  /** The Approval panel (a task's own approval); false where the flow decides it (Flow's New task page). True when unset. */
  showApproval?: boolean;
  /** The Model select of one task (not a schedule's): set where a task may run on a model of its own; left out, the form has none. */
  models?: ModelPicker;
  /** A panel above the Type panel (New PBI: the pills that switch back to its own form). */
  topPanel?: ReactNode;
  /** Set: the title and description are the caller's (New PBI shares them with its work item form). */
  text?: TaskTextControl;
}
