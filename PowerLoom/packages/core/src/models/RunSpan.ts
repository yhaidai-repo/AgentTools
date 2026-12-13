// When a run started and ended; ended is null while it goes.
export interface RunSpan {
  startedAt: Date;
  endedAt: Date | null;
}
