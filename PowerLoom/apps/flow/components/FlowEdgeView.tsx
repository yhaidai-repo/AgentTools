"use client";

import { useCallback, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { BaseEdge, EdgeLabelRenderer, useReactFlow, useStore, type EdgeProps, type ReactFlowState } from "@xyflow/react";
import type { CallSettings } from "@/models/CallSettings";
import type { EdgeKind, FlowEdge } from "@/models/FlowDefinition";
import { callSettingsPlace, routeControlsPlace } from "@/lib/edgeControls";
import { ROLE_TIPS } from "@/lib/edgeKind";
import { edgeRoute } from "@/lib/loopArc";
import { edgeRole } from "@/lib/orchestration";
import { CallSettingsPanel } from "./CallSettingsPanel";
import { CrossIcon } from "./CrossIcon";

// The invisible band around the line that takes the click, so a thin line is easy to select.
const EDGE_HIT_WIDTH = 20;

// How far the controls sit above the cards' layer: more than the lift of a selected card, so they stay on top where they reach over one.
const EDGE_CONTROLS_RAISE = 2000;

// What hovering the line says (the native tooltip), since the line carries no text.
const KIND_TIPS: Record<EdgeKind, string> = {
  required: "Required: the agent must hand off · click to make optional",
  optional: "Optional: the agent may create this task · click to make required"
};

// An edge with its kind drawn by the line alone: solid for required (the source's agent must hand off to the target), dashed
// for optional (it may create the target). Hovering the line tells the kind; a click on it switches the kind and selects it
// (the workspace's onEdgeClick, and Enter or Space on the focused line). A selected edge shows its × at the midpoint, above
// the line so it never sits on it or on a card (on an edge too short to hold it between its cards, above both cards; on a
// backwards edge, which lib/loopArc draws as an arc around both cards, outside the arc's outermost point; lib/edgeControls):
// it removes the edge (Delete works too). In an orchestrated flow the edges are no order: every one is dashed, and a
// selected one out of the entry shows the call's limits beside its ×, over both cards.
export function FlowEdgeView({ id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, selected }: EdgeProps<FlowEdge>) {
  const role = useStore(useCallback((state: ReactFlowState) => edgeRole(source, state.nodeLookup), [source]));
  const kind = role === "order" ? (data?.kind ?? "required") : "optional";
  const layer = useStore(useCallback((state: ReactFlowState) => edgeLayer(state, source, target), [source, target]));
  const from = { x: sourceX, y: sourceY };
  const to = { x: targetX, y: targetY };
  const route = edgeRoute({ source: from, target: to, sourcePosition, targetPosition });
  const isCall = role === "call";
  const spot = isCall ? callSettingsPlace(route, from, to) : routeControlsPlace(route, from, to);
  const place: CSSProperties = { transform: `translate(-50%, ${isCall ? "-100%" : "0"}) translate(${spot.x}px, ${spot.y}px)`, zIndex: layer + EDGE_CONTROLS_RAISE };

  return (
    <>
      <title>{role === "order" ? KIND_TIPS[kind] : ROLE_TIPS[role]}</title>
      <BaseEdge id={id} path={route.path} markerEnd={markerEnd} className={kind} interactionWidth={EDGE_HIT_WIDTH} style={selected ? { stroke: "var(--xy-edge-stroke-selected)" } : undefined} />
      {selected && (
        <EdgeLabelRenderer>
          <EdgeControls id={id} style={place}>
            {isCall && <CallLimits id={id} settings={data ?? {}} />}
          </EdgeControls>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function EdgeControls({ id, style, children }: { id: string; style: CSSProperties; children: ReactNode }) {
  return (
    <div className="edge-label nodrag nopan" style={style}>
      {children}
      <RemoveButton id={id} />
    </div>
  );
}

function CallLimits({ id, settings }: { id: string; settings: CallSettings }) {
  const { updateEdgeData } = useReactFlow();

  return <CallSettingsPanel settings={settings} onChange={(changes) => updateEdgeData(id, changes)} />;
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
