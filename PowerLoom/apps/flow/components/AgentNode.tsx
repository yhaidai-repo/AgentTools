"use client";

import type { CSSProperties } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { AgentNode as AgentNodeType } from "@/models/FlowDefinition";
import { useAgentColor } from "./PipelineContext";

// An agent on the canvas (the editor): its name in its colour, the id in the tooltip. The kind, the title template and the
// runs stay as the node was added with them.
export function AgentNode({ data }: NodeProps<AgentNodeType>) {
  const color = useAgentColor(data.agentId);

  return (
    <div className="node agent" title={data.agentId} style={{ "--agent-color": color } as CSSProperties}>
      <Handle type="target" position={Position.Left} />
      <span className="name">{data.agentLabel}</span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
