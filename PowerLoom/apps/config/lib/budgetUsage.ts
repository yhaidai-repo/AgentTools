import type { UsageLabels } from "@agenttools/usage";
import { spentToday as spentTodayOf } from "@powerloom/core";
import { getUsageStore } from "./usage";

// What the daily budget check counts (core's spentToday with this app's usage store).
export function spentToday(match: UsageLabels = {}): Promise<number | null> {
  return spentTodayOf(getUsageStore(), match);
}
