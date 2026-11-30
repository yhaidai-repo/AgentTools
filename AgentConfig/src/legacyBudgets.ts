import type { AgentBudgets } from "./models/AgentBudgets";

// The budget pairs a system agent had that no longer fit it, by agent id. The vault review ran at 1/3 (a run costs about $1.2, so
// every run stopped on its per-run cap) and then at 30/30 (the per-run reservation took the whole day: a second vault's review
// could not start while one ran). A stored pair that still equals one of them takes the shipped budget; any other pair is the
// user's own and stays.
const LEGACY_BUDGETS: Readonly<Record<string, readonly AgentBudgets[]>> = {
  "vault-review": [{ perRunUsd: 1, dailyUsd: 3 }, { perRunUsd: 30, dailyUsd: 30 }],
};

export function budgetsOf(agentId: string, stored: Partial<AgentBudgets> | undefined, shipped: AgentBudgets): AgentBudgets {
  if (isLegacyPair(agentId, stored)) {
    return shipped;
  }

  return { ...shipped, ...stored };
}

function isLegacyPair(agentId: string, stored: Partial<AgentBudgets> | undefined): boolean {
  return (LEGACY_BUDGETS[agentId] ?? []).some((legacy) => legacy.perRunUsd === stored?.perRunUsd && legacy.dailyUsd === stored?.dailyUsd);
}
