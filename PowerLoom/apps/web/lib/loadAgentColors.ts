import type { AgentColorSource } from "@powerloom/ui";
import { listAgentDefinitions } from "./agentConfig";

// Every stored agent in the config's order with its chosen colour and its label: what colours and names the agents on a page.
export async function loadAgentColors(): Promise<AgentColorSource[]> {
  return (await listAgentDefinitions()).map((agent) => ({ id: agent.id, color: agent.color, label: agent.label }));
}
