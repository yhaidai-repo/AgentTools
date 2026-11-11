import type { FlowEdge } from "@/models/FlowDefinition";

/**
 * A loop's maximum follows its loop, not one edge object: a call drawn again between the same two cards, or switched back to optional
 * after a spell as required, gets the number the loop had; a call that no longer closes a loop gives its number up. `remembered` holds
 * the last number each pair of cards had on a call (source then target) and is updated here. Returns `edges` itself when nothing changes.
 */
export function withLoopMaxKept(edges: readonly FlowEdge[], closingEdgeIds: ReadonlySet<string>, remembered: Map<string, number>): readonly FlowEdge[] {
  for (const edge of edges) {
    if (edge.data?.loopMax !== undefined && closingEdgeIds.has(edge.id)) {
      remembered.set(pairOf(edge), edge.data.loopMax);
    }
  }

  const next = edges.map((edge) => kept(edge, closingEdgeIds.has(edge.id), remembered));

  return next.some((edge, index) => edge !== edges[index]) ? next : edges;
}

function kept(edge: FlowEdge, closes: boolean, remembered: ReadonlyMap<string, number>): FlowEdge {
  if (!closes && edge.data?.loopMax !== undefined) {
    const { loopMax: _given, ...data } = edge.data;

    return { ...edge, data };
  }

  const earlier = remembered.get(pairOf(edge));

  return closes && edge.data?.loopMax === undefined && earlier !== undefined ? { ...edge, data: { ...edge.data!, loopMax: earlier } } : edge;
}

function pairOf(edge: FlowEdge): string {
  return `${edge.source}>${edge.target}`;
}
