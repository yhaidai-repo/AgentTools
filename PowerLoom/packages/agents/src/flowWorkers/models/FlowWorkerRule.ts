// Whether an orchestrated flow lets a run call one worker agent of its edges now, in a live session or through a task. No count caps the
// calls: only a missing approval holds one back.
export interface FlowWorkerRule {
  workerId: string;
  /** Why no call is allowed, when the user was asked and did not approve; null otherwise. */
  refusal: string | null;
  /** A call asks the user to approve the worker (an Ask flow): nobody asked yet, so none is allowed. */
  needsApproval?: boolean;
  /** The user was asked and hasn't answered: the refusal names the question. */
  isAwaitingAnswer?: boolean;
}
