"use client";

import type { NodeProps } from "@xyflow/react";
import type { PipelineNode } from "@/models/PipelineNode";
import { usePipeline } from "./PipelineContext";
import { PipelineHeader } from "./PipelineHeader";

// The frame of one pipeline on the workspace canvas: the header above it, and under the header the problems of the last
// Save, still above the frame: React Flow draws the agent cards over the frame, so a message inside it would be hidden
// behind them. The workspace sizes the frame to the pipeline's nodes (they are its children); dragging the frame's empty
// area, like the header, moves the pipeline with its agents.
export function PipelineGroup({ id }: NodeProps<PipelineNode>) {
  const { view, actions } = usePipeline(id);

  if (view === null) {
    return null;
  }

  return (
    <div className={`pipeline${view.collapsed ? " collapsed" : ""}${view.selected ? " selected" : ""}`}>
      <div className="pipeline-top">
        <PipelineHeader view={view} actions={actions} />
        {view.problems.length > 0 && (
          <ul className="problems pipeline-problems nodrag">
            {view.problems.map((problem) => <li key={problem}>{problem}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
