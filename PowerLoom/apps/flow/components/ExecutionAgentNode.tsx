"use client";

import type { CSSProperties } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { ExecutionCardNode } from "@/models/ExecutionCardNode";
import { useCardColor } from "./ExecutionsCanvasContext";

// An agent on the Executions canvas: the Flows canvas' card without its remove button, tinted by its step's status, with
// the step's runs at its input. The canvas opens the step's task on a click.
export function ExecutionAgentNode({ data }: NodeProps<ExecutionCardNode>) {
  const color = useCardColor(data.agentId);
  const linked = data.taskUrl === null ? "" : " linked";

  return (
    <div className={`node agent ${data.tone}${linked}`} title={`${data.agentId}: ${data.tone}`} style={{ "--agent-color": color } as CSSProperties}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      {data.runCount > 0 && <span className="card-runs">{runsLabel(data.runCount)}</span>}
      <span className="name">{data.agentLabel}</span>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

function runsLabel(count: number): string {
  return count === 1 ? "1 run" : `${count} runs`;
}
