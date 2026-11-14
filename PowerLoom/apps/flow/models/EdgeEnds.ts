import type { Position } from "@xyflow/react";
import type { Point } from "./Point";

/** Where a connection starts and ends: the handle on the source card's right side and the one on the target card's left side, and the sides React Flow reports for them. */
export interface EdgeEnds {
  source: Point;
  target: Point;
  sourcePosition: Position;
  targetPosition: Position;
}
