import { budgetDayStart, type UsageLabels, type UsageSpend } from "@agenttools/usage";
import { spendToday as spendTodayOf, spentToday as spentTodayOf, spentTodayByAgent as spentTodayByAgentOf } from "@powerloom/core";
import { getUsageStore } from "./usage";

// What the daily budget check counts, with how many runs it counts at an estimate (core's spendToday with the web's usage store).
export function spendToday(match: UsageLabels = {}): Promise<UsageSpend> {
  return spendTodayOf(getUsageStore(), match);
}

// What the daily budget check counts (core's spentToday with the web's usage store).
export function spentToday(match: UsageLabels = {}): Promise<number> {
  return spentTodayOf(getUsageStore(), match);
}

// Each agent's spend today, the number its page's Today tile shows.
export function spentTodayByAgent(agentIds: string[]): Promise<Map<string, number>> {
  return spentTodayByAgentOf(getUsageStore(), agentIds);
}

// What the reservations of today's incomplete runs add on top of what those runs cost by their tokens (the budget counts the larger of the two).
export async function budgetReservedToday(agent: string): Promise<number> {
  const records = await getUsageStore().records({ from: budgetDayStart(), match: { agent } });

  return records.reduce((sum, record) => sum + (record.accountingComplete === false ? Math.max(0, (record.budgetReservationUsd ?? 0) - record.costUsd) : 0), 0);
}
