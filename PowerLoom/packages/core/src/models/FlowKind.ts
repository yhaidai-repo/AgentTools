// The kind of a flow (FlowDefinition's `kind`), as the backend's FlowKinds spells it. fixed: the edges are the order of the nodes; a
// definition without a kind is fixed, as is every flow and execution saved before kinds. orchestrated: the edges are what the one entry
// node (the Coordinator) may call, directly or through worker edges, and the order the work is meant to go in. Pure, with no import of the definition, so the definition and its readers can all use it.
export const FLOW_KINDS = ["fixed", "orchestrated"] as const;

export type FlowKind = typeof FLOW_KINDS[number];

/** A definition's kind: its own, else fixed (a definition saved without one). Any other word stays as it is, so it is never read as fixed. */
export function flowKindOf(definition: { kind?: FlowKind }): FlowKind {
  return definition.kind ?? "fixed";
}
