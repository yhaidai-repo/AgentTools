import type { Area } from "./Area";
import type { Point } from "./Point";

/** How a connection of an execution's diagram is drawn: its SVG path, the point on it the eye takes as its middle, and the area it reaches. */
export interface DiagramRoute {
  path: string;
  midpoint: Point;
  bounds: Area;
}
