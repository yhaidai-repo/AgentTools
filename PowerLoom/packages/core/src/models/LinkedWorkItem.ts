// A work item the pull request's comments link that is still to fix, with the id a fix task lists it by (WI-<id>) and the open fix task (of any
// review) that has it.
export interface LinkedWorkItem {
  id: string;
  adoId: number;
  type: string;
  title: string;
  adoState: string;
  heldBy: string | null;
}
