import type { GsdSeed } from "./GsdSeed";
import type { RepoRef } from "./RepoRef";

// A git worktree of its own for a run that changes code (one per PBI branch). The runtime never resolves it: the host
// turns it into the run's `cwd`, setting sources and `env` before the run, and the adapters ignore it.
export interface AgentWorkspace {
  /** The repo, as the host's repo cache knows it. */
  repo: RepoRef;
  /** The run's local branch; created from `baseBranch` the first time, reused with its commits after that. */
  branch: string;
  /** The remote branch a new `branch` starts from. */
  baseBranch: string;
  /** The branch is also on the remote and a run must start from its tip (a pull request's source branch): the worktree is fast-forwarded to it before
   *  the run, its own commits are kept, and a branch that has diverged from the remote is refused. */
  followsRemote?: boolean;
  /** As `followsRemote`, but only while the branch is on the remote (a person set the work branch to a pull request's, or
   *  pushed it); a branch only the runner has stays as it is. */
  followsPushedBranch?: boolean;
  /** Prepares the worktree for GSD (its planning folder, local install and settings) before the run. */
  gsd: boolean;
  /** Settings and files the GSD preparation writes into .planning/; only read when `gsd` is set. */
  gsdSeed?: GsdSeed;
}
