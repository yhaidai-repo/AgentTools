import type { Area } from "./Area";
import type { FlowEdgeKind } from "./FlowDefinition";
import type { Point } from "./Point";

/** A connection of an execution's diagram, routed as the canvas routes it (lib/diagramRoutes): its path, and the middle its gate sits on. */
export interface DiagramConnector {
  id: string;
  kind: FlowEdgeKind;
  /** The node it leaves and the node it feeds. */
  from: string;
  to: string;
  path: string;
  midpoint: Point;
  /** The area its route reaches, for sizing the diagram. */
  bounds: Area;
}
