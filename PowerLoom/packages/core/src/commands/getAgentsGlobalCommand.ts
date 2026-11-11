import type { AgentsGlobal } from "@agenttools/config";
import { spendToday } from "../agentStats/budgetUsage";
import { z } from "zod";
import { budgetLevel } from "../agentStats/budget";
import type { BudgetLevel } from "../models/BudgetLevel";
import type { Command } from "../models/Command";

interface AgentsGlobalView extends AgentsGlobal {
  /** All agents' spend today, every vault (the daily budget counts from 00:00 UTC). */
  spentTodayUsd: number;
  /** How many of today's runs the sum counts at an estimate (no provider total for them). */
  estimatedRuns: number;
  /** Null without a daily budget. */
  budgetLevel: BudgetLevel | null;
}

// The Settings > Agents globals: the kill switch, the pause until a set time, the providers held by a usage limit, the daily
// budget and how full it is.
export const getAgentsGlobalCommand: Command<Record<string, never>, AgentsGlobalView> = {
  name: "agent.global",
  effect: "read",
  description: "Read the agents' global settings: paused (no new runs), pausedUntil (a pause until a set time), providerLimits (the providers whose usage limit is reached, by provider id, with the reason and the time they run again: only their agents wait), the daily budget for all agents together, what they spent today (a run the provider reported no total for counts at its token cost; estimatedRuns says how many) and whether the budget is near (warning) or over (critical).",
  input: z.object({}),
  async run(context) {
    if (!context.agents || !context.usage) {
      return { ok: false, error: "Agent definitions and usage records aren't available here." };
    }

    const global = await context.agents.getGlobal();
    const { costUsd: spentTodayUsd, estimatedRuns } = await spendToday(context.usage);

    return { ok: true, value: { ...global, spentTodayUsd, estimatedRuns, budgetLevel: budgetLevel(spentTodayUsd, global.dailyBudgetUsd) } };
  },
};
