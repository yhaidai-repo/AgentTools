import type { ResolvedRef } from "@agenttools/runtime";

/** The work branch and its base as the runner's clone has them now. */
export interface BranchHeads {
  branch: ResolvedRef;
  base: ResolvedRef;
}
