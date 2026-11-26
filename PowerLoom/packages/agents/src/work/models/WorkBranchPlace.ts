import type { PullRequestSource } from "./PullRequestSource";

// Where a PBI's work happens, as PowerLoom answers it (WorkBranches and WorkBases in PowerLoom.Domain): its work branch, the branch that starts
// from (`base`, null for the repo's base branch), what a person has to answer first when nobody said the base of a hot-fix (`baseQuestion`),
// and the active pull requests of the PBI's family, which a run in their repo follows (`pullRequests`).
export interface WorkBranchPlace {
  branch: string;
  base: string | null;
  baseQuestion: string | null;
  pullRequests: PullRequestSource[];
}
