import type { CanvasNode } from "@/models/CanvasNode";
import type { EdgeKind, FlowEdge } from "@/models/FlowDefinition";

// A click on a connection switches its kind. Pure, so the switch, what the screen reader says and the keys that act are tested
// without the canvas.

const OTHER_KIND: Record<EdgeKind, EdgeKind> = { required: "optional", optional: "required" };

const KIND_WORDS: Record<EdgeKind, string> = { required: "Required", optional: "Optional" };

const TOGGLE_KEYS: readonly string[] = ["Enter", " "];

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

/** The edges with the one named switched to the other kind; the others are the same objects, and so are all of them when none matches. */
export function withEdgeKindToggled(edges: readonly FlowEdge[], id: string): FlowEdge[] {
  return edges.map((edge) => (edge.id === id ? { ...edge, data: { ...edge.data, kind: toggledKind(edge.data?.kind ?? "required") } } : edge));
}

/** What a screen reader says of the connection: its kind, its two cards and what a click does. */
export function edgeAriaLabel(kind: EdgeKind, from: string, to: string): string {
  return `${KIND_WORDS[kind]} call from ${from} to ${to}, click to make ${OTHER_KIND[kind]}`;
}

/** The edges with their `ariaLabel` set from their cards' names; returns `edges` itself when every label is already right. */
export function withEdgeLabels(edges: FlowEdge[], nodes: readonly CanvasNode[]): FlowEdge[] {
  const names = new Map(nodes.map((node) => [node.id, node.type === "agent" ? node.data.agentLabel : node.id]));
  const next = edges.map((edge) => labelled(edge, names));

  return next.some((edge, index) => edge !== edges[index]) ? next : edges;
}

function labelled(edge: FlowEdge, names: ReadonlyMap<string, string>): FlowEdge {
  const label = edgeAriaLabel(edge.data?.kind ?? "required", names.get(edge.source) ?? edge.source, names.get(edge.target) ?? edge.target);

  return edge.ariaLabel === label ? edge : { ...edge, ariaLabel: label };
}
