import type { FlowNode } from "./FlowDefinition";
import type { PipelineNode } from "./PipelineNode";

/** Everything on the workspace canvas: the pipelines' groups and their agent nodes. */
export type CanvasNode = FlowNode | PipelineNode;
