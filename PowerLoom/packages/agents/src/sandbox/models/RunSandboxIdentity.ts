/** Who a run's sandbox belongs to and how long the service keeps it when nothing removes it. */
export interface RunSandboxIdentity {
  /** `powerloom-run-<id>` (stackOwner): the run's end removes the sandbox by this name. */
  owner: string;
  ttlMinutes: number;
}
