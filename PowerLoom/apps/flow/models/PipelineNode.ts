import type { Node } from "@xyflow/react";

/** The group node of one pipeline on the workspace canvas: a frame whose children are the pipeline's nodes. */
export type PipelineNode = Node<{ pipelineId: string }, "pipeline">;
