import type { WorkBranchType } from "./WorkBranchType";

// A change to a PBI's own fields (pbi.update): only the fields present change. The work branch has its own command (pbi.saveBranch).
export interface PbiPatch {
  branchType?: WorkBranchType;
}
