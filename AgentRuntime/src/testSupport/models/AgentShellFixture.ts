import type { ShellTestScratch } from "../shellTestScratch";
import type { ShellResult } from "./ShellResult";

/** A scratch repo and worktree for the runner's own git, and a plain shell with the run's commit identity to compare it with. */
export interface AgentShellFixture {
  scratch: ShellTestScratch;
  cache: string;
  worktree: string;
  /** A file a planted hook appends to when it fires. */
  marker: string;
  /** A command in a plain shell, as Claude Code started it before the sandbox, in the worktree. */
  plain: (command: string) => ShellResult;
}
