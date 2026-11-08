import type { TaskFormValues } from "@powerloom/core";
import type { ActionLink } from "./ActionLink";
import type { ActionResult } from "./ActionResult";

// A task or schedule save: a refusal hands back what was typed, so the form shows it again instead of clearing it.
export interface TaskActionResult extends ActionResult {
  values: TaskFormValues | null;
  /** The task a refusal left created: the message links to it. */
  link?: ActionLink;
}
