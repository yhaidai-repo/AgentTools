import type { RunOutcome } from "./RunOutcome";

export interface FinishInfo {
  outcome: RunOutcome;
  turns: number;
  error?: string | null;
  providerCostUsd?: number | null;
  usageComplete?: boolean;
  /** The runtime says the provider refused the run before any model activity: nothing was spent, so it counts as complete at $0 without a provider total. */
  refusedBeforeModel?: boolean;
  /** What running sub-agents spent that the usage never booked, as the per-run guard estimated it (a budget abort): added
   *  to the run's cost as an estimate. */
  unbookedSubSessionUsd?: number;
}
