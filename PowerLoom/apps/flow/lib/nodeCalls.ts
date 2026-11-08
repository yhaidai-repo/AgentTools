import type { CallRow } from "@/models/CallRow";
import type { CallState } from "@/models/CallState";
import type { CanvasGraph } from "@/models/CanvasGraph";
import type { CanvasNode } from "@/models/CanvasNode";
import type { EdgeKind, FlowEdge, FlowNode } from "@/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import { freeSpot } from "./nodePlacement";
import { agentNode, childrenOf, newEdge, NODE_WIDTH, pipelineOf } from "./workspace";

// A node's calls are its run parameters: the edges that leave it. The node panel lists the agents with Required, Optional
// or Off and the drawn edges say the same thing, so both are read from, and written to, the edges (the stored form).
// Everything here is pure.

const CALL_GAP = 60;

/** One row per agent: Required when an edge to a card of that agent is required, Optional when there is one, else Off. */
export function callRows(agents: readonly FlowAgent[], nodeId: string, graph: CanvasGraph): CallRow[] {
  return agents.map((agent) => ({ agent, state: stateOf(callsTo(graph, nodeId, agent.id)) }));
}

/** The graph after the panel sets `agent` to `state` on the node: its edges are switched or removed, or drawn to a card of that agent (a new one when the pipeline has none). */
export function withCall(graph: CanvasGraph, nodeId: string, agent: FlowAgent, state: CallState): CanvasGraph {
  const source = graph.nodes.find((node) => node.id === nodeId);

  if (source === undefined || source.type !== "agent") {
    return graph;
  }

  const calls = callsTo(graph, nodeId, agent.id);

  if (state === "off") {
    return { nodes: graph.nodes, edges: withoutEdges(graph.edges, calls) };
  }

  if (calls.length > 0) {
    return { nodes: graph.nodes, edges: withKind(graph.edges, calls, state) };
  }

  return withNewCall(graph, source, agent, state);
}

/** The optional edges a freshly dropped card starts with: to every card of its pipeline whose task kind its agent may create (the agent's canAssign). */
export function prefilledCalls(pipelineId: string, node: FlowNode, agent: FlowAgent, siblings: readonly FlowNode[]): FlowEdge[] {
  return siblings.filter((sibling) => sibling.id !== node.id && agent.canAssign.includes(sibling.data.kind)).map((sibling) => newEdge(pipelineId, node.id, sibling.id, "optional"));
}

/** The one card the panel is for: exactly one agent card selected; null for none, several or a frame. */
export function selectedAgentNode(nodes: readonly CanvasNode[]): FlowNode | null {
  const selected = nodes.filter((node): node is FlowNode => node.type === "agent" && node.selected === true);

  return selected.length === 1 ? selected[0] : null;
}

function stateOf(calls: readonly FlowEdge[]): CallState {
  if (calls.some((edge) => kindOf(edge) === "required")) {
    return "required";
  }

  return calls.length > 0 ? "optional" : "off";
}

function kindOf(edge: FlowEdge): EdgeKind {
  return edge.data?.kind ?? "required";
}

function cardsOfAgent(graph: CanvasGraph, agentId: string): FlowNode[] {
  return graph.nodes.filter((node): node is FlowNode => node.type === "agent" && node.data.agentId === agentId);
}

function callsTo(graph: CanvasGraph, nodeId: string, agentId: string): FlowEdge[] {
  const targets = new Set(cardsOfAgent(graph, agentId).map((card) => card.id));

  return graph.edges.filter((edge) => edge.source === nodeId && targets.has(edge.target));
}

function withoutEdges(edges: readonly FlowEdge[], removed: readonly FlowEdge[]): FlowEdge[] {
  const ids = new Set(removed.map((edge) => edge.id));

  return edges.filter((edge) => !ids.has(edge.id));
}

function withKind(edges: readonly FlowEdge[], changed: readonly FlowEdge[], kind: EdgeKind): FlowEdge[] {
  const ids = new Set(changed.map((edge) => edge.id));

  return edges.map((edge) => (ids.has(edge.id) ? { ...edge, data: { kind } } : edge));
}

function withNewCall(graph: CanvasGraph, source: FlowNode, agent: FlowAgent, kind: EdgeKind): CanvasGraph {
  const pipelineId = pipelineOf(source) ?? "";
  const existing = cardsOfAgent(graph, agent.id).find((card) => card.id !== source.id && card.parentId === source.parentId);

  if (existing !== undefined) {
    return { nodes: graph.nodes, edges: [...graph.edges, newEdge(pipelineId, source.id, existing.id, kind)] };
  }

  const created = agentNode(pipelineId, agent, spotBeside(graph, source));

  return { nodes: [...graph.nodes, created], edges: [...graph.edges, newEdge(pipelineId, source.id, created.id, kind)] };
}

function spotBeside(graph: CanvasGraph, source: FlowNode) {
  const taken = childrenOf(graph.nodes, pipelineOf(source) ?? "").map((card) => card.position);

  return freeSpot({ x: source.position.x + NODE_WIDTH + CALL_GAP, y: source.position.y }, taken);
}
