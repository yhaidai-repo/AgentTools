// What the hand-over depends on besides the task itself.
export interface HandOverFacts {
  /** The task types the agent may hand on to when the run config names none. */
  canAssign: readonly string[];
  /** Whether an enabled agent can review a branch that has no pull request. */
  hasBranchReviewer: boolean;
  /** The tasks earlier runs of the task handed on to, by their type. */
  handedOn: ReadonlyMap<string, string>;
}
