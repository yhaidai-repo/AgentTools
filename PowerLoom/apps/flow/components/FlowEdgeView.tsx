"use client";

import { useCallback, type CSSProperties, type MouseEvent } from "react";
import { BaseEdge, EdgeLabelRenderer, getBezierPath, useReactFlow, useStore, type EdgeProps, type ReactFlowState } from "@xyflow/react";
import type { EdgeKind, FlowEdge } from "@/models/FlowDefinition";
import { edgeControlsPlace } from "@/lib/edgeControls";
import { CrossIcon } from "./CrossIcon";

// The invisible band around the line that takes the click, so a thin line is easy to select.
const EDGE_HIT_WIDTH = 20;

// How far the controls sit above the cards' layer: more than the lift of a selected card, so they stay on top where they reach over one.
const EDGE_CONTROLS_RAISE = 2000;

const EDGE_KINDS: EdgeKind[] = ["required", "optional"];

const KIND_LABELS: Record<EdgeKind, string> = { required: "Required", optional: "Optional" };

// What hovering the line says (the native tooltip), since the line carries no text.
const KIND_TIPS: Record<EdgeKind, string> = {
  required: "Required: the agent must hand off · click to select",
  optional: "Optional: the agent may create this task · click to select"
};

// An edge with its kind drawn by the line alone: solid for required (the source's agent must hand off to the target), dashed
// for optional (it may create the target). Hovering the line tells the kind. A selected edge shows its controls at the
// midpoint, above the line so they never sit on it or on a card (on an edge too short to hold them between its cards, above
// both cards; lib/edgeControls): a × that removes it (Delete works too) and a Required | Optional switch.
export function FlowEdgeView({ id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, selected }: EdgeProps<FlowEdge>) {
  const kind = data?.kind ?? "required";
  const layer = useStore(useCallback((state: ReactFlowState) => edgeLayer(state, source, target), [source, target]));
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const spot = edgeControlsPlace({ x: sourceX, y: sourceY }, { x: targetX, y: targetY });
  const place: CSSProperties = { transform: `translate(-50%, 0) translate(${spot.x}px, ${spot.y}px)`, zIndex: layer + EDGE_CONTROLS_RAISE };

  return (
    <>
      <title>{KIND_TIPS[kind]}</title>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} className={kind} interactionWidth={EDGE_HIT_WIDTH} style={selected ? { stroke: "var(--xy-edge-stroke-selected)" } : undefined} />
      {selected && (
        <EdgeLabelRenderer>
          <EdgeControls id={id} kind={kind} style={place} />
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function EdgeControls({ id, kind, style }: { id: string; kind: EdgeKind; style: CSSProperties }) {
  return (
    <div className="edge-label nodrag nopan" style={style}>
      <RemoveButton id={id} />
      <KindSwitch id={id} kind={kind} />
    </div>
  );
}

function KindSwitch({ id, kind }: { id: string; kind: EdgeKind }) {
  return (
    <div className="edge-kind-switch" role="group" aria-label="Connection kind">
      {EDGE_KINDS.map((option) => (
        <KindOption key={option} id={id} option={option} active={option === kind} />
      ))}
    </div>
  );
}

function KindOption({ id, option, active }: { id: string; option: EdgeKind; active: boolean }) {
  const { updateEdgeData } = useReactFlow();
  const choose = () => updateEdgeData(id, { kind: option });

  return (
    <button type="button" className={`edge-kind-option${active ? " active" : ""}`} aria-pressed={active} onClick={choose}>
      {KIND_LABELS[option]}
    </button>
  );
}

function RemoveButton({ id }: { id: string }) {
  const { deleteElements } = useReactFlow();
  const text = "Remove connection";

  function remove(event: MouseEvent) {
    event.stopPropagation();
    void deleteElements({ edges: [{ id }] });
  }

  return (
    <button type="button" className="edge-remove nodrag nopan" onClick={remove} title={text} aria-label={text}>
      <CrossIcon size={10} />
    </button>
  );
}

// The layer React Flow draws this edge on: the higher of its two cards' (a card inside a frame sits above it, a selected one
// far above). The controls take that layer raised by EDGE_CONTROLS_RAISE, so they sit over the line and over either card.
function edgeLayer(state: ReactFlowState, source: string, target: string): number {
  return Math.max(layerOf(state, source), layerOf(state, target));
}

function layerOf(state: ReactFlowState, nodeId: string): number {
  const node = state.nodeLookup.get(nodeId);

  return node?.parentId ? node.internals.z : 0;
}
