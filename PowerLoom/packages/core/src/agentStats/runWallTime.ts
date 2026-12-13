import type { RunSpan } from "../models/RunSpan";

// Agent time is the runs' own clock: a running run counts to `now`, and runs that overlap count twice.
export function runWallMs(run: RunSpan, now: Date): number {
  return Math.max((run.endedAt ?? now).getTime() - run.startedAt.getTime(), 0);
}

export function sumWallMs(runs: readonly RunSpan[], now: Date): number {
  return runs.reduce((sum, run) => sum + runWallMs(run, now), 0);
}
