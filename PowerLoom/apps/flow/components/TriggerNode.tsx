"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { TriggerNode as TriggerNodeType } from "@/models/FlowDefinition";

// The fixed start of every flow: fires when the execution starts (real triggers are deferred, design 2026-11-03).
export function TriggerNode(_props: NodeProps<TriggerNodeType>) {
  return (
    <div className="node trigger">
      <div className="node-head">
        <span className="label">▶ Trigger</span>
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
