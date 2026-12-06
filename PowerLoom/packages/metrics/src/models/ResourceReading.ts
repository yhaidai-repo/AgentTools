/** What a sampler reads once a minute besides the requests: null where the source has no such number. */
export interface ResourceReading {
  memoryBytes: number | null;
  /** CPU time used since the previous reading. */
  cpuMs: number | null;
  inProgress: number | null;
}
