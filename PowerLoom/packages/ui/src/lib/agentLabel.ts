import type { AgentColorSource } from "../models/AgentColorSource";

// The one place an agent is named for a person: its label (Research, Review), else its id for an agent that is no longer configured
// or a list that came without labels. The id stays in the URLs.
export function agentLabelOf(agents: readonly AgentColorSource[], agentId: string): string {
  return agents.find((agent) => agent.id === agentId)?.label || agentId;
}
