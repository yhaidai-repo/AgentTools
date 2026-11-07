import type { Edge, Node } from "@xyflow/react";
import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import { TRIGGER_NODE_ID, type FlowDefinition as SavedDefinition, type FlowEdge as SavedEdge, type FlowEdgeKind, type FlowNode as SavedNode } from "@powerloom/core/src/models/FlowDefinition";

// The canvas types of the Flow app, over the one definition contract (@powerloom/core's FlowDefinition, what
// PowerLoom's `flow.definition` holds). `toSavedDefinition` and `fromSavedDefinition` map the canvas to the contract
// (flow.save) and back.
export type { FlowEdgeKind, SavedDefinition, SavedEdge, SavedNode };
export { TRIGGER_NODE_ID };

export type EdgeKind = FlowEdgeKind;

/** What an agent node carries. */
export type AgentNodeData = {
  agentId: string;
  agentLabel: string;
  handles: string[];
  kind: string;
  titleTemplate: string;
  /** How many runs the node is expected to take (a hint for the agent and the progress; the sketch: Agent 3 three times). */
  runs: number;
  /** The node's own approval mode, kept as saved; the flow's when left out. */
  approval?: ApprovalMode;
};

export type TriggerNodeData = Record<string, never>;

export type FlowEdgeData = {
  kind: EdgeKind;
};

export type AgentNode = Node<AgentNodeData, "agent">;
export type TriggerNode = Node<TriggerNodeData, "trigger">;
export type FlowNode = AgentNode | TriggerNode;
export type FlowEdge = Edge<FlowEdgeData, "flow">;

export const DEFAULT_TITLE = "{kind} for {flow}";

export function triggerNode(position = { x: 40, y: 160 }): TriggerNode {
  return { id: TRIGGER_NODE_ID, type: "trigger", position, deletable: false, data: {} };
}

/**
 * The canvas as the contract PowerLoom saves (flow.save): no labels, handles or execution state. On the workspace the
 * ids carry the flow's prefix (`<flowId>/`); it is stripped here, so a definition never holds it. The flow's approval mode
 * is written only when it is `auto`: `ask` is what a definition without one means.
 */
export function toSavedDefinition(nodes: FlowNode[], edges: FlowEdge[], prefix = "", approval: ApprovalMode = "ask"): SavedDefinition {
  const bare = (id: string) => (prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id);

  return {
    nodes: nodes.map((node): SavedNode => (node.type === "agent"
      ? { id: bare(node.id), type: "agent", agent: node.data.agentId, kind: node.data.kind, title: node.data.titleTemplate.trim() || DEFAULT_TITLE, runs: Math.max(1, node.data.runs), ...(node.data.approval ? { approval: node.data.approval } : {}), position: node.position }
      : { id: TRIGGER_NODE_ID, type: "trigger", position: node.position })),
    edges: edges.map((edge): SavedEdge => ({ id: bare(edge.id), from: bare(edge.source), to: bare(edge.target), kind: edge.data?.kind ?? "required" })),
    ...(approval === "auto" ? { approval } : {}),
  };
}

/** The contract back on the canvas; `agents` supplies the labels and handles the palette knows, `prefix` goes before every id. */
export function fromSavedDefinition(definition: SavedDefinition, agents: ReadonlyMap<string, { label: string; handles: string[] }>, prefix = ""): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes = definition.nodes.map((node): FlowNode => (node.type === "agent"
    ? { id: prefix + node.id, type: "agent", position: node.position, data: { agentId: node.agent, agentLabel: agents.get(node.agent)?.label ?? node.agent, handles: handlesOf(agents.get(node.agent)?.handles, node.kind), kind: node.kind, titleTemplate: node.title, runs: node.runs ?? 1, ...(node.approval ? { approval: node.approval } : {}) } }
    : { ...triggerNode(node.position), id: prefix + TRIGGER_NODE_ID }));
  const edges = definition.edges.map((edge): FlowEdge => ({ id: prefix + edge.id, source: prefix + edge.from, target: prefix + edge.to, type: "flow", data: { kind: edge.kind } }));

  return { nodes, edges };
}

// A saved kind the agent no longer handles stays selectable, so the node shows what was saved (the API refuses it on Save).
function handlesOf(handles: string[] | undefined, kind: string): string[] {
  const known = handles ?? [];

  return known.includes(kind) ? known : [...known, kind];
}

export function newNodeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
