import type { AgentRequest } from "@agenttools/runtime";

// A request ready to run in its workspace; `release` gives the repo back when the run ends (the worktree stays). `isQuiet` (default true) says the run's processes
// were ended: when they were not, its branch is not taken, as something may still be writing its git dir.
export interface ResolvedWorkspace {
  request: AgentRequest;
  release: (isQuiet?: boolean) => void | Promise<void>;
}
