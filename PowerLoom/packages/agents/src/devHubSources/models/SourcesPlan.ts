import type { OutsideToolResult } from "../../models/OutsideToolResult";
import type { PcCheckoutBuild } from "./PcCheckoutBuild";
import type { UnpushedBranch } from "./UnpushedBranch";

// What start_stack does about the branch's repos before anything starts: nothing special (every repo is on the PC or pushed), import these, or refuse with this answer.
// `notes` (Read PC checkouts) tell the agent where a repo's code comes from: a PC checkout, uncommitted edits, files left out. `checkouts` are the repos DevHub
// builds from the PC checkout the task names (start_stack passes them on).
export type SourcesPlan =
  | { kind: "none"; notes?: string[]; checkouts?: PcCheckoutBuild[] }
  | { kind: "import"; branches: UnpushedBranch[]; notes?: string[]; checkouts?: PcCheckoutBuild[] }
  | { kind: "refused"; result: OutsideToolResult };
