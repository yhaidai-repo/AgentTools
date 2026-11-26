// What an orchestrated flow lets a run do with one worker agent in one mode (live sessions or tasks): `maxCalls` calls now, counted per
// run for live sessions and per flow execution for tasks, and what a call past them gets.
export interface FlowWorkerRule {
  workerId: string;
  maxCalls: number;
  /** With 0 calls, why none is allowed, when it is for more than the number. */
  refusal: string | null;
  /** A call asks the user to approve the worker (an Ask flow): nobody asked yet, so none is allowed. */
  needsApproval?: boolean;
  /** The user was asked and hasn't answered: the refusal names the question. */
  isAwaitingAnswer?: boolean;
}
