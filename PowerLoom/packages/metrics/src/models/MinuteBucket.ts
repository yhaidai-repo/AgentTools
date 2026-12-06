/** One minute's running totals; `savedVersion` is the version PowerLoom has acknowledged. */
export interface MinuteBucket {
  requests: number;
  durationMs: number;
  workingSetBytes: number | null;
  cpuMs: number | null;
  inProgress: number | null;
  version: number;
  savedVersion: number;
}
