import type { TestCase } from "@powerloom/core";

// The Active cases one regression run replays, and what is left out or left for the next run.
export interface RegressionBatch {
  cases: TestCase[];
  /** Active cases still to replay after this batch (they wait for the next run). */
  remaining: number;
  skippedDrafts: number;
}
