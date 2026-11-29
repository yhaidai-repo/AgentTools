import type { Edge, Node } from "@xyflow/react";
import { detectedLoopsOf } from "@powerloom/core/src/flowLoops";
import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import type { FlowDefinition as SavedDefinition, FlowEdge as SavedEdge, FlowEdgeKind, FlowNode as SavedNode } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowKind } from "@powerloom/core/src/models/FlowKind";

// The canvas types of the Flow app, over the one definition contract (@powerloom/core's FlowDefinition, what
// PowerLoom's `flow.definition` holds). `toSavedDefinition` and `fromSavedDefinition` map the canvas to the contract
// (flow.save) and back.
export type { FlowEdgeKind, SavedDefinition, SavedEdge, SavedNode };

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
  /** True on the entry of an orchestrated flow (the Coordinator); kept as saved. */
  entry?: boolean;
};

/** `maxCalls` and `mode` are call settings of earlier versions: nothing reads them, and a stored one goes back into the save as it came. */
export type FlowEdgeData = Pick<SavedEdge, "maxCalls" | "mode"> & {
  kind: EdgeKind;
  /** On the call that closes a loop: the loop's maximum passes (the chip in the loop's middle edits it). Saved as `loops[].max`. */
  loopMax?: number;
};

export type AgentNode = Node<AgentNodeData, "agent">;
export type FlowNode = AgentNode;
export type FlowEdge = Edge<FlowEdgeData, "flow">;

export const DEFAULT_TITLE = "{kind} for {flow}";

/**
 * The canvas as the contract PowerLoom saves (flow.save): no labels, handles or execution state. On the workspace the
 * ids carry the flow's prefix (`<flowId>/`); it is stripped here, so a definition never holds it. No flow approval mode is
 * written: approval is the flow's own setting (FlowSettings), saved beside the definition (user decision 2026-11-09).
 * `kind` is written only when the pipeline has one. An orchestrated flow's connections are permissions, not an order, so
 * it holds no loops.
 */
export function toSavedDefinition(nodes: FlowNode[], edges: FlowEdge[], prefix = "", kind?: FlowKind): SavedDefinition {
  const shape = savedShape(nodes, edges, prefix);
  const { loops: _given, ...unlooped } = shape;
  const definition: SavedDefinition = kind === undefined ? unlooped : { ...unlooped, kind };
  const loops = kind === "orchestrated" ? [] : detectedLoopsOf(shape).map((loop) => ({ closingEdge: loop.closingEdge, max: loop.max }));

  return loops.length === 0 ? definition : { ...definition, loops };
}

/**
 * The nodes and edges as the contract has them, with the maximum of every call that carries one in `loops` (no detection: a call
 * that closes no loop keeps its number here until the canvas drops it). What the loop rules are checked on (lib/loopChips); the
 * saved definition is toSavedDefinition's, which keeps only the calls that do close a loop.
 */
export function savedShape(nodes: FlowNode[], edges: FlowEdge[], prefix = ""): SavedDefinition {
  const bare = (id: string) => (prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id);
  const maxima = edges.flatMap((edge) => (edge.data?.loopMax === undefined ? [] : [{ closingEdge: bare(edge.id), max: edge.data.loopMax }]));
  const definition: SavedDefinition = {
    nodes: nodes.map((node): SavedNode => ({ id: bare(node.id), type: "agent", agent: node.data.agentId, kind: node.data.kind, title: node.data.titleTemplate.trim() || DEFAULT_TITLE, runs: Math.max(1, node.data.runs), ...(node.data.approval ? { approval: node.data.approval } : {}), position: node.position, ...(node.data.entry === undefined ? {} : { entry: node.data.entry }) })),
    edges: edges.map((edge): SavedEdge => ({ id: bare(edge.id), from: bare(edge.source), to: bare(edge.target), kind: edge.data?.kind ?? "required", ...ignoredSettingsOf(edge.data) })),
  };

  return maxima.length === 0 ? definition : { ...definition, loops: maxima };
}

/** The contract back on the canvas; `agents` supplies the labels and handles the palette knows, `prefix` goes before every id. */
export function fromSavedDefinition(definition: SavedDefinition, agents: ReadonlyMap<string, { label: string; handles: string[] }>, prefix = ""): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes = definition.nodes.map((node): FlowNode => ({ id: prefix + node.id, type: "agent", position: node.position, data: { agentId: node.agent, agentLabel: agents.get(node.agent)?.label ?? node.agent, handles: handlesOf(agents.get(node.agent)?.handles, node.kind), kind: node.kind, titleTemplate: node.title, runs: node.runs ?? 1, ...(node.approval ? { approval: node.approval } : {}), ...(node.entry === undefined ? {} : { entry: node.entry }) } }));
  const maxima = new Map((definition.loops ?? []).flatMap((loop) => (loop.max === undefined ? [] : [[loop.closingEdge, loop.max] as const])));
  const edges = definition.edges.map((edge): FlowEdge => ({ id: prefix + edge.id, source: prefix + edge.from, target: prefix + edge.to, type: "flow", data: { kind: edge.kind, ...ignoredSettingsOf(edge), ...(maxima.has(edge.id) ? { loopMax: maxima.get(edge.id) } : {}) } }));

  return { nodes, edges };
}

// Only what the connection holds: a setting it never had is not written in.
function ignoredSettingsOf({ maxCalls, mode }: Pick<SavedEdge, "maxCalls" | "mode"> = {}): Pick<SavedEdge, "maxCalls" | "mode"> {
  return { ...(maxCalls === undefined ? {} : { maxCalls }), ...(mode === undefined ? {} : { mode }) };
}

// A saved kind the agent no longer handles stays selectable, so the node shows what was saved (the API refuses it on Save).
function handlesOf(handles: string[] | undefined, kind: string): string[] {
  const known = handles ?? [];

  return known.includes(kind) ? known : [...known, kind];
}

export function newNodeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
