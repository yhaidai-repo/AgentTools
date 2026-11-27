import type { Action } from "./Action";
import type { Outcome } from "./Outcome";

/** How a caller asks its person for the yes an action needs; PowerLoom asks itself and never counts on a client's own prompt. */
export interface PersonApprover {
  /** Ok once the person said yes to this call; the error says why the action doesn't run. */
  askToRun(action: Action<unknown, unknown>): Promise<Outcome<void>>;
}
