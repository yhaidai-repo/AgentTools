"use client";

import { useCallback, type CSSProperties } from "react";
import { BaseEdge, EdgeLabelRenderer, getBezierPath, useReactFlow, useStore, type EdgeProps, type ReactFlowState } from "@xyflow/react";
import type { EdgeKind, FlowEdge } from "@/models/FlowDefinition";

// An edge with its kind on it: required (solid; the source's agent must hand off to the target) or optional (dashed; it may
// create the target). The pill on the edge toggles the kind; a selected edge is removed with Delete. The label sits on a
// solid pill above the line, never under it.
export function FlowEdgeView({ id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, selected }: EdgeProps<FlowEdge>) {
  const kind = data?.kind ?? "required";
  const layer = useStore(useCallback((state: ReactFlowState) => edgeLayer(state, source, target), [source, target]));
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const place: CSSProperties = { transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, zIndex: layer };

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} className={kind} style={selected ? { stroke: "var(--accent)" } : undefined} />
      <EdgeLabelRenderer>
        <EdgeLabel id={id} kind={kind} style={place} />
      </EdgeLabelRenderer>
    </>
  );
}

function EdgeLabel({ id, kind, style }: { id: string; kind: EdgeKind; style: CSSProperties }) {
  const { updateEdgeData } = useReactFlow();
  const other: EdgeKind = kind === "required" ? "optional" : "required";
  const toggle = () => updateEdgeData(id, { kind: other });

  return (
    <div className="edge-label nodrag nopan" style={style}>
      <button type="button" className={`edge-kind ${kind}`} title={`Click to make ${other} · select and press Delete to remove`} onClick={toggle}>
        {kind}
      </button>
    </div>
  );
}

// The layer React Flow draws this edge on: the higher of its two cards' (a card inside a frame sits above it, a selected one
// far above). The label takes the same layer; it comes after the edges in the document, so it sits over its line, and before
// the cards, so it sits under a card of the same layer.
function edgeLayer(state: ReactFlowState, source: string, target: string): number {
  return Math.max(layerOf(state, source), layerOf(state, target));
}

function layerOf(state: ReactFlowState, nodeId: string): number {
  const node = state.nodeLookup.get(nodeId);

  return node?.parentId ? node.internals.z : 0;
}
