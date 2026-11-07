import type { FlowEdge, FlowNode } from "./FlowDefinition";
import type { PipelineFrame } from "./PipelineFrame";
import type { PipelineNode } from "./PipelineNode";

/** One pipeline as canvas elements: its group, the group's children and the edges between them. */
export interface OpenedPipeline {
  group: PipelineNode;
  children: FlowNode[];
  edges: FlowEdge[];
  frame: PipelineFrame;
}
