import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";

/** The agents the flow's nodes use that are switched off (or no longer exist), once each, in node order. */
export function disabledAgentsOf(definition: FlowDefinition, agents: readonly Pick<FlowAgent, "id" | "enabled">[]): string[] {
  const enabled = new Map(agents.map((agent) => [agent.id, agent.enabled]));
  const used = definition.nodes.flatMap((node) => (node.type === "agent" ? [node.agent] : []));

  return [...new Set(used)].filter((id) => enabled.get(id) !== true);
}
