import type { AgentColorSource } from "@powerloom/ui";
import { getAgentConfig } from "./agentConfig";

// Every stored agent in the config's order with its chosen colour: what colours the agents named on a page.
export async function loadAgentColors(): Promise<AgentColorSource[]> {
  return (await getAgentConfig().list()).map((agent) => ({ id: agent.id, color: agent.color }));
}
