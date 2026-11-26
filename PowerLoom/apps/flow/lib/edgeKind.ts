import type { CanvasNode } from "@/models/CanvasNode";
import type { EdgeRole } from "@/models/EdgeRole";
import type { EdgeKind, FlowEdge } from "@/models/FlowDefinition";
import { edgeRole, nodesById } from "./orchestration";

// A click on a fixed flow's connection switches its kind; an orchestrated flow's connections have none to switch. Pure, so the switch, what the screen reader says and the keys that act are tested
// without the canvas.

const OTHER_KIND: Record<EdgeKind, EdgeKind> = { required: "optional", optional: "required" };

const KIND_WORDS: Record<EdgeKind, string> = { required: "Required", optional: "Optional" };

const TOGGLE_KEYS: readonly string[] = ["Enter", " "];

/** What hovering the line of an orchestrated flow's connection says. */
export const ROLE_TIPS: Record<Exclude<EdgeRole, "order">, string> = {
  call: "Call: the entry may call this agent · select to set its limits",
  idle: "No effect: only the entry's connections are calls",
};

const ROLE_LABELS: Record<Exclude<EdgeRole, "order">, (from: string, to: string) => string> = {
  call: (from, to) => `Call from ${from} to ${to}, select to set its limits`,
  idle: (from, to) => `Connection from ${from} to ${to} with no effect: only the entry's connections are calls`,
};

export function toggledKind(kind: EdgeKind): EdgeKind {
  return OTHER_KIND[kind];
}

/** The keys that act on a focused connection: the same two that select it. */
export function isEdgeToggleKey(key: string): boolean {
  return TOGGLE_KEYS.includes(key);
}

/** A click with no modifier key: Ctrl, Cmd and Shift add to a selection, so they only select. */
export function isPlainClick(event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean {
  return !event.shiftKey && !event.ctrlKey && !event.metaKey;
}

/** The edges with the one named switched to the other kind (a fixed flow's only); the others are the same objects, and so are all of them when none matches. */
export function withEdgeKindToggled(edges: readonly FlowEdge[], id: string, nodes: readonly CanvasNode[] = []): FlowEdge[] {
  const lookup = nodesById(nodes);

  return edges.map((edge) => (edge.id === id && edgeRole(edge.source, lookup) === "order" ? toggled(edge) : edge));
}

function toggled(edge: FlowEdge): FlowEdge {
  return { ...edge, data: { ...edge.data, kind: toggledKind(edge.data?.kind ?? "required") } };
}

/** What a screen reader says of a fixed flow's connection: its kind, its two cards and what a click does. */
export function edgeAriaLabel(kind: EdgeKind, from: string, to: string): string {
  return `${KIND_WORDS[kind]} call from ${from} to ${to}, click to make ${OTHER_KIND[kind]}`;
}

/** The edges with their `ariaLabel` set from their cards' names; returns `edges` itself when every label is already right. */
export function withEdgeLabels(edges: FlowEdge[], nodes: readonly CanvasNode[]): FlowEdge[] {
  const lookup = nodesById(nodes);
  const names = new Map(nodes.map((node) => [node.id, node.type === "agent" ? node.data.agentLabel : node.id]));
  const next = edges.map((edge) => labelled(edge, edgeRole(edge.source, lookup), names));

  return next.some((edge, index) => edge !== edges[index]) ? next : edges;
}

function labelled(edge: FlowEdge, role: EdgeRole, names: ReadonlyMap<string, string>): FlowEdge {
  const from = names.get(edge.source) ?? edge.source;
  const to = names.get(edge.target) ?? edge.target;
  const label = role === "order" ? edgeAriaLabel(edge.data?.kind ?? "required", from, to) : ROLE_LABELS[role](from, to);

  return edge.ariaLabel === label ? edge : { ...edge, ariaLabel: label };
}
