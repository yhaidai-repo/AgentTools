import { runSubscriptionShares, type RunSubscriptionShare, type UsageRecord, type UsageStore } from "@agenttools/usage";

// The longest window is a week; one more day covers a run that started before the window did.
const LOOKBACK_MS = 8 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 2000;

// The usage records of the latest window: every agent's, since the subscription windows span all of them.
export function recentUsageRecords(usage: UsageStore): Promise<UsageRecord[]> {
  return usage.records({ from: new Date(Date.now() - LOOKBACK_MS) }, MAX_RECORDS);
}

// Every run's share of the window periods it ran in, by run id.
export async function loadRunShares(usage: UsageStore): Promise<Map<string, RunSubscriptionShare[]>> {
  const shares = runSubscriptionShares(await recentUsageRecords(usage));
  const byRun = new Map<string, RunSubscriptionShare[]>();

  for (const share of shares) {
    byRun.set(share.runId, [...(byRun.get(share.runId) ?? []), share]);
  }

  return byRun;
}
