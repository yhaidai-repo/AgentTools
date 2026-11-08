import { loadRunShares as loadRunSharesOf, recentUsageRecords } from "@powerloom/core";
import { subscriptionStatus, type RunSubscriptionShare, type SubscriptionStatus } from "@agenttools/usage";
import { getUsageStore } from "./usage";

// Each provider's windows as the latest run reported them, and PowerLoom's share of them (no snapshots: usage is read during
// runs only, user decision 2026-10-02).
export async function loadSubscriptionStatus(): Promise<SubscriptionStatus[]> {
  return subscriptionStatus(await recentUsageRecords(getUsageStore()));
}

// Every run's share of the window periods it ran in. Periods span all agents, so all their runs are loaded.
export function loadRunShares(): Promise<Map<string, RunSubscriptionShare[]>> {
  return loadRunSharesOf(getUsageStore());
}
