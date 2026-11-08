import type { CanvasNode } from "./CanvasNode";
import type { FlowEdge } from "./FlowDefinition";

/** The workspace canvas's nodes and edges, as one value a pure change takes and returns. */
export interface CanvasGraph {
  nodes: CanvasNode[];
  edges: FlowEdge[];
}
