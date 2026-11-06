import { disabledAgentsOf } from "./disabledAgents";
import { loadAgentPalette } from "./agents";
import { getFlow } from "./flows";
import { loadRunTargets, type RunTargets } from "./targets";

/** What the Run dialog needs: the targets of the vault and the flow's agents that are switched off. */
export interface RunOptions extends RunTargets {
  disabledAgents: string[];
}

export async function loadRunOptions(vault: string, flowId: string): Promise<RunOptions> {
  const [targets, flow, palette] = await Promise.all([loadRunTargets(vault), getFlow(flowId, vault), loadAgentPalette()]);
  const disabledAgents = flow && palette.error === null ? disabledAgentsOf(flow.definition, palette.agents) : [];

  return { ...targets, disabledAgents };
}
