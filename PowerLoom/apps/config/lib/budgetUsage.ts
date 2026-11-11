import type { UsageLabels, UsageSpend } from "@agenttools/usage";
import { spendToday as spendTodayOf, spentToday as spentTodayOf } from "@powerloom/core";
import { getUsageStore } from "./usage";

// What the daily budget check counts, with how many runs it counts at an estimate .
export function spendToday(match: UsageLabels = {}): Promise<UsageSpend> {
  return spendTodayOf(getUsageStore(), match);
}

// What the daily budget check counts (core's spentToday with this app's usage store).
export function spentToday(match: UsageLabels = {}): Promise<number> {
  return spentTodayOf(getUsageStore(), match);
}
