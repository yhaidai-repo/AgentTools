import type { GsdSeed } from "@agenttools/runtime";
import type { GitIdentity } from "./GitIdentity";
import type { GsdRuntime } from "./GsdRuntime";

export interface GsdWorktreeOptions {
  /** The per-PBI git worktree the run uses as its cwd. */
  worktree: string;
  /** The installed `@opengsd/gsd-core` package folder. */
  gsdCore: string;
  /** Author and committer of the run's commits. */
  identity: GitIdentity;
  /** The run's settings and starting files for .planning/. */
  seed?: GsdSeed;
  /** The runtime the run's model belongs to; Claude by default. GSD is installed for both either way. */
  runtime?: GsdRuntime;
}
