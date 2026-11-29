// Who takes a built branch, decided before the run starts by its approval, its run config, whether it is in a flow, whether
// an agent can review the branch and what earlier runs of the task handed on.
export interface HandOver {
  /** A person reviews the branch, pushes it and opens the pull request. */
  toPerson: boolean;
  /** The task types the run hands the build on to with intent continue. */
  nextSteps: string[];
  /** The next step the person's task waits for before they push, or null when it waits for none. */
  personWaitsFor: string | null;
  /** The task types the run may not hand the build to. */
  refusedSteps: string[];
  /** The tasks earlier runs of the task handed on to, by their type. */
  handedOn: ReadonlyMap<string, string>;
}
