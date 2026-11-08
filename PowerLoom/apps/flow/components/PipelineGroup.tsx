"use client";

import type { NodeProps } from "@xyflow/react";
import type { PipelineNode } from "@/models/PipelineNode";
import { usePipeline } from "./PipelineContext";
import { PipelineHeader } from "./PipelineHeader";

// The frame of one pipeline on the workspace canvas: the header above it, the problems of the last Save inside it. The
// workspace sizes the frame to the pipeline's nodes (they are its children); the frame itself lets clicks through.
export function PipelineGroup({ id }: NodeProps<PipelineNode>) {
  const { view, actions } = usePipeline(id);

  if (view === null) {
    return null;
  }

  return (
    <div className={`pipeline${view.collapsed ? " collapsed" : ""}${view.selected ? " selected" : ""}`}>
      <PipelineHeader view={view} actions={actions} />
      {!view.collapsed && view.problems.length > 0 && (
        <ul className="problems pipeline-problems nodrag">
          {view.problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
    </div>
  );
}
