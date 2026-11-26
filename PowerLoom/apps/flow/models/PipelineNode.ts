import type { Node } from "@xyflow/react";
import type { FlowKind } from "@powerloom/core/src/models/FlowKind";

/** The group node of one pipeline on the workspace canvas: a frame whose children are the pipeline's nodes. `kind` is the flow's, left out as saved (fixed). */
export type PipelineNode = Node<{ pipelineId: string; kind?: FlowKind }, "pipeline">;
