import type { CustomizationLook } from "./CustomizationLook";
import type { ShellHostCall } from "./ShellHostCall";
import type { ShellRouted } from "./ShellRouted";

// The host's own place for EVERY shell command of a run (PowerLoom: the run's sandbox container, which has no secrets and no
// network). Asked after the run's guards allowed the call, for the main session and its sub-agents alike; the command never
// runs in the runner. A host that cannot run the command throws: the call is denied, never run in the runner's shell.
export interface ShellHost {
  /** The result as the shell tool shows it. For a background call the process is started, and the result says how to read and stop it. */
  run(call: ShellHostCall): Promise<ShellRouted>;

  /** One look, made when a skill or sub-agent is about to start: the processes an earlier shell call left running, then the `.claude`, `.codex` and `.agents` entries
   *  below the worktree's root and in the run's git dir, then the processes again, in one command, so a writer that is alive during the look cannot write and
   *  exit between its parts unseen. Never remembered: made at every call. A failed look throws, and the call is denied. */
  customizationLook?(): Promise<CustomizationLook>;
}
