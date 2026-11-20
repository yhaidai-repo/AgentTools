import type { OutsideToolResult } from "../../models/OutsideToolResult";
import type { UnpushedBranch } from "./UnpushedBranch";

// What start_stack does about the branch's repos before anything starts: nothing special (every repo is on the PC or pushed), import these, or refuse with this answer.
export type SourcesPlan =
  | { kind: "none" }
  | { kind: "import"; branches: UnpushedBranch[] }
  | { kind: "refused"; result: OutsideToolResult };
