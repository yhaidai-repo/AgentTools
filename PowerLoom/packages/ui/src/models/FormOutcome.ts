import type { ActionResult } from "./ActionResult";

export interface FormOutcome {
  result: ActionResult;
  /** The files to put back into the form's file input; a new array for every failed submit. */
  restore?: File[];
}
