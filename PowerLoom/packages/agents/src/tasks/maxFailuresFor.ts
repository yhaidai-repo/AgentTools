import type { AgentDeps } from "../models/AgentDeps";
import { numberOption } from "../stage";

// PowerLoom's backend has the same default (AgentSummaryDefaults.MaxFailures; a test there compares them).
export const DEFAULT_MAX_FAILURES = 3;

// The failed attempts after which a task of the agent is blocked; a task of an agent that is gone is blocked at once.
export async function maxFailuresFor(deps: Pick<AgentDeps, "config">, agentId: string): Promise<number> {
  const agent = await deps.config.get(agentId);

  return agent ? numberOption(agent, "maxFailures", DEFAULT_MAX_FAILURES) : 1;
}
