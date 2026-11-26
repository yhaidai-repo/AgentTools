import type { ModelUsage } from "./ModelUsage";
import type { RunOutcome } from "./RunOutcome";
import type { SubscriptionUsage } from "./SubscriptionUsage";
import type { TokenTotals } from "./TokenTotals";
import type { UsageLabels } from "./UsageLabels";

export interface UsageRecord extends TokenTotals {
  runId: string;
  labels: UsageLabels;
  startedAt: Date;
  endedAt: Date;
  durationMs: number;
  turns: number;
  outcome: RunOutcome;
  error: string | null;
  /** Our calculation from tokens × prices, fixed at run time. A run stopped at its per-run budget adds what its running
   *  sub-agents spent unbooked (see bookedCostUsd). */
  costUsd: number;
  /** Set when costUsd includes running sub-agents the usage never booked (a budget abort ends them before the SDK books
   *  their tokens): the booked part; the rest of costUsd is the per-run guard's estimate. Null or omitted otherwise. */
  bookedCostUsd?: number | null;
  /** False means costUsd is the measured lower bound or includes an estimate; it must not approve a daily budget. Legacy records omit it. */
  accountingComplete?: boolean;
  /** Explicitly authorized provisional charge for budget checks only; does not complete usage accounting. */
  budgetReservationUsd?: number | null;
  /** What the provider reported, for comparison only. */
  providerCostUsd: number | null;
  models: ModelUsage[];
  /** The subscription's usage windows over the run; empty for API-key runs or older records. */
  subscription: SubscriptionUsage[];
}
