"use client";

import type { CSSProperties, MouseEvent } from "react";
import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import type { AgentNode as AgentNodeType } from "@/models/FlowDefinition";
import { useAgentColor } from "./PipelineContext";

// An agent on the canvas (the editor): its name in its colour, the id in the tooltip, and a remove button on hover. The kind,
// the title template and the runs stay as the node was added with them.
export function AgentNode({ id, data }: NodeProps<AgentNodeType>) {
  const color = useAgentColor(data.agentId);

  return (
    <div className="node agent" title={data.agentId} style={{ "--agent-color": color } as CSSProperties}>
      <Handle type="target" position={Position.Left} />
      <span className="name">{data.agentLabel}</span>
      <RemoveButton id={id} label={data.agentLabel} />
      <Handle type="source" position={Position.Right} />
    </div>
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

function CrossIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
    </svg>
  );
}
