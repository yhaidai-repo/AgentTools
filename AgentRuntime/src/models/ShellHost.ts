import type { ShellHostCall } from "./ShellHostCall";
import type { ShellRouted } from "./ShellRouted";

// The host's own place for EVERY shell command of a run (PowerLoom: the run's sandbox container, which has no secrets and no
// network). Asked after the run's guards allowed the call, for the main session and its sub-agents alike; the command never
// runs in the runner. A host that cannot run the command throws: the call is denied, never run in the runner's shell.
export interface ShellHost {
  /** The result as the shell tool shows it. For a background call the process is started, and the result says how to read and stop it. */
  run(call: ShellHostCall): Promise<ShellRouted>;

  /** The `.claude` folders below the worktree's root (the top-level one excluded), as paths; empty when there is none. Asked before a skill or sub-agent starts. */
  nestedCustomizations?(): Promise<string[]>;
}
