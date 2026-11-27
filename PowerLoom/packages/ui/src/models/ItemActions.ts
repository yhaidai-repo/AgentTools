import type { FormAction } from "./FormAction";

// The app's server actions behind the forms of a task's page (each app runs them as the same commands).
export interface ItemActions {
  /** Answer, dismiss, finish or cancel an open item, with its files. */
  close: FormAction;
  /** Edit an agent task's title and description. */
  edit: FormAction;
  /** Set or clear an agent task's priority. */
  setPriority: FormAction;
  /** Save a test task's own notes. */
  saveNotes: FormAction;
  /** Attach files to an agent task that is still to do. */
  attach: FormAction;
  /** Submit a finding to the vault's register. */
  submitFinding: FormAction;
}
