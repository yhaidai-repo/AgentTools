import type { CommonConfigGuard } from "../../repos/CommonConfigGuard";
import type { ShellTestScratch } from "../shellTestScratch";

/** A scratch repo and worktree with a CommonConfigGuard that records the keys it restores. */
export interface ConfigGuardFixture {
  scratch: ShellTestScratch;
  cache: string;
  worktree: string;
  guard: CommonConfigGuard;
  restored: string[][];
  /** The repo's shared config, as `git config --list` prints it. */
  config: () => string;
}
