"use client";

import type { CSSProperties, MouseEvent } from "react";
import { Handle, Position, useConnection, useReactFlow, type NodeProps } from "@xyflow/react";
import type { AgentNode as AgentNodeType } from "@/models/FlowDefinition";
import { CrossIcon } from "./CrossIcon";
import { useAgentColor, useIsAgentPaused } from "./PipelineContext";

// An agent on the canvas (the editor), in the agent card look the Executions steps share (agent-card.css): its name in its
// colour on a left edge of the same colour, the id in the tooltip, and a remove button on hover. The kind, the title
// template and the runs stay as the node was added with them. A connection starts from either side handle (the canvas
// connects in both directions) and ends on any part of the card. The card is one line; a turned-off agent's card is dimmed and
// gets a second line tagged "paused" (user decision 2026-11-09).
export function AgentNode({ id, data }: NodeProps<AgentNodeType>) {
  const color = useAgentColor(data.agentId);
  const isPaused = useIsAgentPaused(data.agentId);

  return (
    <div className={`agent-card agent-node${isPaused ? " paused" : ""}`} title={data.agentId} style={{ "--agent-color": color } as CSSProperties}>
      <DropArea id={id} />
      <Handle id="in" type="target" position={Position.Left} />
      <span className="agent-card-name">{data.agentLabel}</span>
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
  return (
    <span className="agent-card-line">
      <span className="agent-node-paused" title={`${label} is turned off; its steps wait until it is turned on`}>paused</span>
    </span>
  );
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
