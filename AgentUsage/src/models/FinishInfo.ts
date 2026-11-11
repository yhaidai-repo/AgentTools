import type { RunOutcome } from "./RunOutcome";

export interface FinishInfo {
  outcome: RunOutcome;
  turns: number;
  error?: string | null;
  providerCostUsd?: number | null;
  usageComplete?: boolean;
  /** The runtime says the provider refused the run before any model activity: nothing was spent, so it counts as complete at $0 without a provider total. */
  refusedBeforeModel?: boolean;
}
