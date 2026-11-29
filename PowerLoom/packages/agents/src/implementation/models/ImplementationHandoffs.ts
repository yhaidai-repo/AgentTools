// What an implementation run handed off: the planning task that takes the review's changes back, the person's
// hand-over task (review the branch, push, open the pull request) with its id, and the tasks the work was handed
// on to (by this run with intent continue, or by an earlier run), by their type.
export interface ImplementationHandoffs {
  hasPlanning: boolean;
  handOverId: string | null;
  continuedTo: ReadonlyMap<string, string>;
}
