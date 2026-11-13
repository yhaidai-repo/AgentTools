/** What the sandbox hosts of a run need to know of it: who owns the sandbox, how long it may live, and the variables a call gets. */
export interface SandboxedRun {
  runId: string;
  limits: { timeoutMs: number };
  env?: Record<string, string>;
}
