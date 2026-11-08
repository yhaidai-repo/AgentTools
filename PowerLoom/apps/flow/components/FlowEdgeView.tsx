"use client";

import { useCallback, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { BaseEdge, EdgeLabelRenderer, getBezierPath, useReactFlow, useStore, type EdgeProps, type ReactFlowState } from "@xyflow/react";
import type { EdgeKind, FlowEdge } from "@/models/FlowDefinition";
import { useDismiss } from "./useDismiss";

// An edge with its kind on it: required (solid; the source's agent must hand off to the target) or optional (dashed; it may
// create the target). The pill on the edge toggles the kind; the dots next to it open a small menu that switches the kind
// or removes the edge. The label sits on a solid pill above the line, never under it.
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
  const { updateEdgeData, deleteElements } = useReactFlow();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const other: EdgeKind = kind === "required" ? "optional" : "required";
  const toggle = () => updateEdgeData(id, { kind: other });
  const remove = () => void deleteElements({ edges: [{ id }] });

  useDismiss(open, root, close);

  const openMenu = (event: MouseEvent) => {
    event.preventDefault();
    setOpen(true);
  };

  return (
    <div ref={root} className="edge-label nodrag nopan" style={style}>
      <button type="button" className={`edge-kind ${kind}`} title="Click to switch required / optional" onClick={toggle} onContextMenu={openMenu}>
        {kind}
      </button>
      <button type="button" className="edge-more" title="Edge menu" aria-label="Edge menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⋯
      </button>
      {open && (
        <div className="edge-menu" role="menu" onClick={close}>
          <button type="button" className="menu-item" role="menuitem" onClick={toggle}>Make {other}</button>
          <button type="button" className="menu-item danger-item" role="menuitem" onClick={remove}>Remove edge</button>
        </div>
      )}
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
