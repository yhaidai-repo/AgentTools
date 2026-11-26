import type { RunWorktree } from "./RunWorktree";

// Where the run's worktree is told to the sandbox tools. The tools are built before the runner prepares the worktree
// (its runtime does that as the run starts), so they read `current` when they are called.
export interface RunWorktreeSlot {
  current: RunWorktree | null;
  /** The last worktree the run had; stays when the run's agent has ended, for the writers that read its files afterwards. */
  last?: RunWorktree | null;
  /** The message of the one commit the run hands over (`#<id> <summary>`), set once its writer saved what it built: when the run ends, the runner
   *  folds the run's commits into that commit (KI-023). On the slot, not on `current`: a continued run replays its writer's call before its worktree
   *  is open. */
  handOverCommit?: string;
}
