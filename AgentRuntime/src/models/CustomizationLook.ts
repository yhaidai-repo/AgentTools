/** What a host saw when it looked, once, at what could start a skill or sub-agent from files the agent wrote. */
export interface CustomizationLook {
  /** The `.claude`, `.codex` and `.agents` entries below the worktree's root (the top-level ones excluded) and in the run's git dir, as paths. */
  folders: string[];
  /** The processes an earlier shell call left running, as `pid command line`; empty while a call is in flight (its own processes cannot be told apart). */
  processes: string[];
}
