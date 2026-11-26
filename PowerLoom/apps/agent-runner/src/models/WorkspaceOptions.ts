import type { AgentRequest, FileHost, RepoRef, SquashOutcome, SquashRequest } from "@agenttools/runtime";
import type { OpenHandOvers } from "./OpenHandOvers";
import type { RunBranchHandOver } from "./RunBranchHandOver";
import type { RunShellHost } from "./RunShellHost";
import type { WorkspaceIdentities } from "./WorkspaceIdentities";
import type { WorktreeSandboxPrep } from "./WorktreeSandboxPrep";

export interface WorkspaceOptions {
  /** Where the runs' branch worktrees are kept: `<worktreeRoot>/<repo>/<branch>`. */
  worktreeRoot: string;
  /** The installed `@opengsd/gsd-core` package folder; null where the runner has none, so a GSD workspace fails. */
  gsdCore: string | null;
  /** Author and committer of the runs' commits: the user, found per repo. */
  identities: WorkspaceIdentities;
  /** Makes the worktree ready to be mounted into the run's sandbox. */
  sandboxPrep: WorktreeSandboxPrep;
  /** The shell host of a run that has the shell grant: where all of its shell commands run (the run's sandbox). None: the run has no shell. */
  shellHost?: (request: AgentRequest) => RunShellHost | null;
  /** The file host of a Codex run in a worktree (its Read, Edit and Write work in the run's sandbox). None: the run has no file tools. */
  fileHost?: (request: AgentRequest) => FileHost | null;
  /** True while the run's sandbox can be reached: a run with the shell grant then works in the sandbox, with a git dir of its own (RunRepos). */
  sandboxAvailable?: () => boolean;
  /** Takes a sandboxed run's branch back into the shared clone. */
  handOver?: RunBranchHandOver;
  /** Before a sandboxed run opens its branch: settles an earlier run of that branch whose commits were not taken (a failure of it never stops the run). */
  settleEarlierRuns?: (repo: RepoRef, branch: string, runId: string) => Promise<string[]>;
  /** Which of the hand-over tasks are still being worked on, to release the hold of a closed one. Without it, a hold is never released here. */
  openHandOvers?: OpenHandOvers;
  /** Folds the commits the run made on the worktree's branch into its one hand-over commit, once the branch is in the shared clone (squashBranch).
   *  Without it, the commits stay as the run made them. */
  squash?: (worktree: string, request: SquashRequest) => Promise<SquashOutcome>;
  /** The tip of the worktree's branch (branchTip): where a run on the shared clone starts, which its squash folds from. */
  branchTip?: (worktree: string, branch: string) => Promise<string | null>;
}
