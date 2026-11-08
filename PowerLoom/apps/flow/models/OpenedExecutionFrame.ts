import type { ExecutionCardNode } from "./ExecutionCardNode";
import type { FlowEdge } from "./FlowDefinition";
import type { PipelineNode } from "./PipelineNode";
import type { Size } from "./Size";

/** One flow's frame on the Executions canvas before it is placed: its group, cards, edges and size. */
export interface OpenedExecutionFrame {
  group: PipelineNode;
  cards: ExecutionCardNode[];
  edges: FlowEdge[];
  size: Size;
}
