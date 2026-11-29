import type { AgentDefinition } from "@agenttools/config";
import { DEFAULT_SUB_AGENT_MAX_TURNS } from "@agenttools/runtime";
import { numberOption } from "../stage";

// Declared in agentDefaults' TOOLSET_OPTIONS.
export const SUB_AGENT_MAX_TURNS_OPTION = "subAgentMaxTurns";

/** The turns each sub-agent of the agent's runs may take on its own. */
export function subAgentTurnLimitOf(agent: AgentDefinition): number {
  return numberOption(agent, SUB_AGENT_MAX_TURNS_OPTION, DEFAULT_SUB_AGENT_MAX_TURNS);
}
