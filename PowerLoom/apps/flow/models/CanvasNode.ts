import type { FlowNode } from "./FlowDefinition";
import type { PipelineNode } from "./PipelineNode";

/** Everything on the workspace canvas: the pipelines' groups and their agent and trigger nodes. */
export type CanvasNode = FlowNode | PipelineNode;
