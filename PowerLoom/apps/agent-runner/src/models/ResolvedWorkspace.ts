import type { AgentRequest } from "@agenttools/runtime";

// A request ready to run in its workspace; `release` gives the repo back when the run ends (the worktree stays). `isQuiet` (default true) says the run's processes
// were ended: when they were not, its branch is not taken, as something may still be writing its git dir. `hasFinished` (default false) says the agent's
// run ended in success: only then are its commits folded into its hand-over commit, as a run stopped early keeps only its result.
export interface ResolvedWorkspace {
  request: AgentRequest;
  release: (isQuiet?: boolean, hasFinished?: boolean) => void | Promise<void>;
}
