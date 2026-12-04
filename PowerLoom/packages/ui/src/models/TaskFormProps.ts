import type { ModelPicker, PcCheckoutChoice, PbiChoice, TaskFormValues } from "@powerloom/core";
import type { ReactNode } from "react";
import type { TaskActionResult } from "./TaskActionResult";
import type { TaskFlowChoice } from "./TaskFlowChoice";
import type { TestSuiteChoice } from "./TestSuiteChoice";
import type { TaskTextControl } from "./TaskTextControl";

export interface TaskFormProps {
  /** The app's server action that creates the task (or saves the schedule); a refusal hands back what was typed. */
  action: (previous: TaskActionResult | null, form: FormData) => Promise<TaskActionResult>;
  values: TaskFormValues;
  /** The zone the vault's schedules are read in (its Work hours zone): the schedule panel works out its next runs in it. */
  scheduleZone: string;
  types: string[];
  /** Set: the type pills show only this type, chosen and read-only. */
  fixedType?: string;
  customTypes?: string[];
  repos: string[];
  /** Where the Repositories panel's "turn them on" link goes; the app's own /settings when unset. */
  settingsHref?: string;
  accept?: string;
  cancelHref: string;
  /** The task's PBI picker: the vault's PBIs matching the text by title or id (the app asks its database). */
  searchPbi: (text: string) => Promise<PbiChoice[]>;
  /** The checkouts PowerLoom knows, which the PC checkout select offers; none: the field is typed, with a hint. */
  pcCheckouts?: PcCheckoutChoice[];
  /** The repos a test task's suite can use, with their saved features; left out, the form has no suite fields. */
  suites?: TestSuiteChoice[];
  /** Set: the task runs in this flow, which decides its approval and holds the schedule. Left out: the task's own Approval and Schedule show. */
  flow?: TaskFlowChoice;
  /** The Model select of one task (not a schedule's): set where a task may run on a model of its own; left out, the form has none. */
  models?: ModelPicker;
  /** A panel above the Type panel (New PBI: the pills that switch back to its own form, then the Flow select). */
  topPanel?: ReactNode;
  /** Set: the title and description are the caller's (New PBI shares them with its work item form). */
  text?: TaskTextControl;
}
