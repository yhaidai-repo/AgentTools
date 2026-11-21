import type { UsageLabels } from "./UsageLabels";

// One daily budget as the start check counts it today. `remainingUsd` is the limit minus what is spent and reserved,
// signed: an overrun shows below zero.
export interface DailyBudgetSnapshot {
  match: UsageLabels;
  limitUsd: number;
  spentUsd: number;
  /** What runs in progress reserved at their start and haven't settled yet. */
  reservedUsd: number;
  remainingUsd: number;
}
