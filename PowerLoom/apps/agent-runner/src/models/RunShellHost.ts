import type { ShellHost } from "@agenttools/runtime";

// A run's shell host, and what the runner asks of it when the run's agent has ended.
export interface RunShellHost extends ShellHost {
  /** Ends whatever the run's commands left running, before the runner reads the run's files. */
  quiesce?(): Promise<void>;
}
