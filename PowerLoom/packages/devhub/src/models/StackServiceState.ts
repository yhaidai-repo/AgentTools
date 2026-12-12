// One service of the running stack. workers: the background workers the stack's config enabled (null for a service
// without a worker configuration).
export interface StackServiceState {
  name: string;
  running: boolean;
  url: string | null;
  log: string | null;
  errorLog: string | null;
  workers?: string[] | null;
  // What the host's worker check saw start, and its verdict ("starting", "verified", "ok", "failed: <reason>", or why it
  // did not check); both stay unset for a service without a worker configuration.
  workersSeen?: string[] | null;
  workerCheck?: string | null;
  // The AppHost's resource state ("Running", "Waiting", "FailedToStart", ...), its health and the target each
  // switchable dependency points at.
  state?: string;
  health?: string | null;
  targets?: Record<string, string>;
}
