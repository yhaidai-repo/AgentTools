import type { FlowAgent } from "@/models/FlowAgent";

/** The agents whose label or id holds the query, ignoring case; every agent for a blank query. */
export function matchingAgents(agents: readonly FlowAgent[], query: string): FlowAgent[] {
  const needle = query.trim().toLowerCase();

  if (needle === "") {
    return [...agents];
  }

  return agents.filter((agent) => agent.label.toLowerCase().includes(needle) || agent.id.toLowerCase().includes(needle));
}
