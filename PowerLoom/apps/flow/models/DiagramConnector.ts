import type { FlowEdgeKind } from "./FlowDefinition";

/** A straight line of an execution's diagram, from the right edge of one card to the left edge of the card it feeds. */
export interface DiagramConnector {
  id: string;
  kind: FlowEdgeKind;
  /** The node it feeds. */
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
