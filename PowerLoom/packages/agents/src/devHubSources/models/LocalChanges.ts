import type { PcCheckoutBuild } from "./PcCheckoutBuild";
import type { UnpushedBranch } from "./UnpushedBranch";

/** With Read PC checkouts ticked: the copies of a branch DevHub must be sent (PowerLoom's, not pushed or with uncommitted edits), the repos DevHub builds from the PC
 *  checkout the task names, and what to tell the agent about where each repo's code comes from. */
export interface LocalChanges {
  branches: UnpushedBranch[];
  checkouts: PcCheckoutBuild[];
  notes: string[];
}
