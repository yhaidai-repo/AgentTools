import type { WorkBranchType } from "./WorkBranchType";

// A change to a PBI's own fields (pbi.update): only the fields present change. The work branch has its own command (pbi.saveBranch); its
// base is here too (an empty string clears it), so it changes without restating the branch.
export interface PbiPatch {
  branchType?: WorkBranchType;
  base?: string;
}
