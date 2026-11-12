/** One shell call of the agent, as the host's shell gets it (see ShellHost). */
export interface ShellHostCall {
  command: string;
  /** The shell's folder: where the command starts. */
  cwd: string;
  /** The call's own timeout in milliseconds, when it gave one. */
  timeoutMs: number | null;
  /** The tool call's id; the host names the call by it, to stop it. */
  callId: string;
  /** The agent asked for a process that keeps running after the call (the Bash tool's run_in_background). */
  background: boolean;
  /** Aborted when the run is: the host stops the call. */
  signal?: AbortSignal;
}
