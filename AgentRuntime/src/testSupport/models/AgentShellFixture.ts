import type { ShellTestScratch } from "../shellTestScratch";
import type { ShellResult } from "./ShellResult";

/** A scratch repo and worktree with the agent's shell wrapped by the hotfix, and the same shell as Claude Code starts it today. */
export interface AgentShellFixture {
  scratch: ShellTestScratch;
  cache: string;
  worktree: string;
  /** A file a planted hook appends to when it fires. */
  marker: string;
  /** A git template folder holding a `pre-commit` hook that fires the marker. */
  template: string;
  /** A command of the agent's shell: wrapped by the hotfix. */
  agent: (command: string) => ShellResult;
  /** The same command in a shell as Claude Code starts it today. */
  plain: (command: string) => ShellResult;
}
