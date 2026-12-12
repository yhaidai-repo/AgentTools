import type { ActionResult } from "./ActionResult";
import type { FormAction } from "./FormAction";

// The app's server actions behind the PBI page's controls (each app runs them as the same commands).
export interface PbiPageActions {
  addAttachment: FormAction;
  saveRepos: FormAction;
  saveSkills: FormAction;
  saveBranch: FormAction;
  saveUserNotes: FormAction;
  addConfluenceLink: FormAction;
  /** Start refinement. */
  prepare: (adoId: number) => Promise<ActionResult>;
  /** Start planning. */
  plan: (adoId: number) => Promise<ActionResult>;
  close: (adoId: number) => Promise<ActionResult>;
  reopen: (adoId: number) => Promise<ActionResult>;
  /** Leaves the page for the app's list when the PBI is gone. */
  deletePbi: (adoId: number) => Promise<ActionResult>;
  loadFromConfluence: (adoId: number, url: string) => Promise<ActionResult>;
  removeConfluenceLink: (adoId: number, url: string) => Promise<ActionResult>;
}
