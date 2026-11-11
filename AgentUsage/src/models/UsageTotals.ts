import type { RunOutcome } from "./RunOutcome";
import type { TokenTotals } from "./TokenTotals";

// Aggregate for one group (value of the grouping label).
export interface UsageTotals extends TokenTotals {
  group: string;
  runs: number;
  failures: number;
  costUsd: number;
  /** False means the displayed sum includes runs counted at an estimate (see estimatedRuns). */
  accountingComplete?: boolean;
  /** Runs the sum counts at their token cost because the provider reported no total for them. */
  estimatedRuns?: number;
  durationMs: number;
  lastRunAt: Date | null;
  lastOutcome: RunOutcome | null;
}
