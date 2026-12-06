/** A minute's absolute totals of this process, as PowerLoom's `POST /api/status/performance/samples` takes them. */
export interface PerformanceSample {
  /** The minute's start, UTC ISO. */
  minute: string;
  instanceId: string;
  requests: number;
  durationMs: number;
  workingSetBytes: number | null;
  cpuMs: number | null;
  inProgress: number | null;
  /** Orders this process's own acknowledgements; PowerLoom ignores it. */
  version: number;
}
