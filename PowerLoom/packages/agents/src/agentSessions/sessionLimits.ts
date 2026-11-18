import type { AgentDefinition } from "@agenttools/config";
import { numberOption } from "../stage";
import type { SessionLimits } from "./models/SessionLimits";

// The caller's Config options that bound its agent sessions (declared in agentDefaults' TOOLSET_OPTIONS).
export const MAX_SESSIONS_OPTION = "maxAgentSessionsPerRun";
export const SESSION_BUDGET_OPTION = "agentSessionBudgetUsd";
export const SESSION_TURNS_OPTION = "agentSessionMaxTurns";
export const SESSION_MINUTES_OPTION = "agentSessionTimeoutMinutes";

const DEFAULT_MAX_SESSIONS = 5;
const DEFAULT_BUDGET_USD = 0.5;
const DEFAULT_TURNS = 12;
const DEFAULT_MINUTES = 5;
const MINUTE_MS = 60_000;

/** The calls (start_agent and send_to_agent) the caller may make in one run. */
export function maxSessionsOf(caller: AgentDefinition): number {
  return numberOption(caller, MAX_SESSIONS_OPTION, DEFAULT_MAX_SESSIONS);
}

/** An agent session's own budget, turns and time: what the caller's Config says, never more than the worker's own limits allow
 *  or than the caller has left of its budget. */
export function sessionLimitsOf(caller: AgentDefinition, worker: AgentDefinition, remainingBudgetUsd: number): SessionLimits {
  const minutes = Math.min(numberOption(caller, SESSION_MINUTES_OPTION, DEFAULT_MINUTES), worker.limits.timeoutMinutes);

  return {
    maxSessions: maxSessionsOf(caller),
    budgetUsd: smallestBudget([numberOption(caller, SESSION_BUDGET_OPTION, DEFAULT_BUDGET_USD), worker.budgets.perRunUsd, remainingBudgetUsd]),
    maxTurns: Math.min(numberOption(caller, SESSION_TURNS_OPTION, DEFAULT_TURNS), worker.limits.maxTurns),
    timeoutMs: minutes * MINUTE_MS,
  };
}

// A cap of zero or less means no cap (as a per-run budget of 0 does elsewhere); at least one number is a real cap.
function smallestBudget(caps: number[]): number {
  return Math.min(...caps.filter((cap) => cap > 0), Infinity);
}
