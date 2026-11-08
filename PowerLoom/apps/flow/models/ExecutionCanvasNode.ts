import type { ExecutionCardNode } from "./ExecutionCardNode";
import type { PipelineNode } from "./PipelineNode";

/** Everything on the Executions canvas: each flow's frame (the Flows canvas' group node) and its agent cards. */
export type ExecutionCanvasNode = PipelineNode | ExecutionCardNode;
