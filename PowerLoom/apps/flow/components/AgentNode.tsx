"use client";

import type { CSSProperties, MouseEvent } from "react";
import { Handle, Position, useConnection, useReactFlow, type NodeProps } from "@xyflow/react";
import type { AgentNode as AgentNodeType } from "@/models/FlowDefinition";
import { useAgentColor, useIsAgentPaused } from "./PipelineContext";

// An agent on the canvas (the editor): its name in its colour, the id in the tooltip, and a remove button on hover. The kind,
// the title template and the runs stay as the node was added with them. A connection starts from either side handle (the
// canvas connects in both directions) and ends on any part of the card. A turned-off agent's card is dimmed and tagged
// "paused" (user decision 2026-11-09).
export function AgentNode({ id, data }: NodeProps<AgentNodeType>) {
  const color = useAgentColor(data.agentId);
  const isPaused = useIsAgentPaused(data.agentId);

  return (
    <div className={`node agent${isPaused ? " paused" : ""}`} title={data.agentId} style={{ "--agent-color": color } as CSSProperties}>
      <DropArea id={id} />
      <Handle id="in" type="target" position={Position.Left} />
      <span className="name">{data.agentLabel}</span>
      {isPaused && <PausedTag label={data.agentLabel} />}
      <RemoveButton id={id} label={data.agentLabel} />
      <Handle id="out" type="source" position={Position.Right} />
    </div>
  );
}

// A handle as big as the card that only receives: it ignores the pointer until a connection is being drawn from another
// card, so the card still drags, and then a drop anywhere on it connects.
function DropArea({ id }: { id: string }) {
  const connection = useConnection();
  const isTarget = connection.inProgress && connection.fromNode.id !== id;

  return <Handle id="card" type="target" position={Position.Left} isConnectableStart={false} className={`node-drop${isTarget ? " receiving" : ""}`} />;
}

function PausedTag({ label }: { label: string }) {
  return <span className="paused-tag" title={`${label} is turned off; its steps wait until it is turned on`}>paused</span>;
}

function RemoveButton({ id, label }: { id: string; label: string }) {
  const { deleteElements } = useReactFlow();
  const text = `Remove ${label}`;

  function remove(event: MouseEvent) {
    event.stopPropagation();
    void deleteElements({ nodes: [{ id }] });
  }

  return (
    <button type="button" className="node-remove nodrag nopan" onClick={remove} title={text} aria-label={text}>
      <CrossIcon />
    </button>
  );
}

function CrossIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
    </svg>
  );
}
