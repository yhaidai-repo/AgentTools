import { budgetDayStart, type UsageLabels, type UsageSpend, type UsageStore } from "@agenttools/usage";

// What the daily budget check counts: finished runs since the budget day started (a running run counts once it ends), a run
// without a provider total at its token cost, or its reservation if larger, or $0; the estimated runs are counted apart.
export function spendToday(usage: UsageStore, match: UsageLabels = {}): Promise<UsageSpend> {
  return usage.spendSince(budgetDayStart(), match);
}

export async function spentToday(usage: UsageStore, match: UsageLabels = {}): Promise<number> {
  return (await spendToday(usage, match)).costUsd;
}

// Each agent's spend today, the number its page's Today tile shows (one read for all of them).
export async function spentTodayByAgent(usage: UsageStore, agentIds: string[]): Promise<Map<string, number>> {
  const spent = await usage.spendByAgentSince(budgetDayStart());

  return new Map(agentIds.map((agent) => [agent, spent.get(agent)?.costUsd ?? 0]));
}
