import type { AgentExtensions, OpenedRunRepo, WorktreeGitDirs } from "@agenttools/runtime";
import type { GitIdentityEnv } from "./GitIdentityEnv";

// A run's worktree after the runner opened and prepared it: the environment its commits need, its git dirs in the shared clone, and (when its sandbox
// mounts it) the run's own git dir, and (a GSD run) the commands, agents and settings it is given instead of the worktree's own.
export interface PreparedWorktree {
  env: GitIdentityEnv;
  dirs: WorktreeGitDirs;
  run: OpenedRunRepo | null;
  extensions: AgentExtensions | null;
}
