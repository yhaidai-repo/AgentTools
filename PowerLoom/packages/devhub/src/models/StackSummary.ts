import type { StackPhase } from "./StackPhase";

// GET /stacks: a project DevHub has a stack for, and whose it is.
export interface StackSummary {
  project: string;
  phase: StackPhase;
  owner: string | null;
}
