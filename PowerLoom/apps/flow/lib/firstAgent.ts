import { agentNodesOf, type FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import { topologicalOrder } from "./stations";

/** The flow's first agent node, the one a task the flow runs for goes to; null for a flow without agents. */
export function firstAgentNode(definition: FlowDefinition) {
  const [firstId] = topologicalOrder(definition);

  return agentNodesOf(definition).find((node) => node.id === firstId) ?? null;
}

/** The kind of the flow's first agent, the one a task the flow runs for goes to; null for a flow without agents. */
export function firstAgentKind(definition: FlowDefinition): string | null {
  return firstAgentNode(definition)?.kind ?? null;
}
