import type { ArcSide } from "./ArcSide";
import type { Point } from "./Point";

/** How a connection is drawn: its SVG path, the point on it the eye takes as its middle, and the side it arcs on (null for a forward connection). */
export interface EdgeRoute {
  path: string;
  midpoint: Point;
  side: ArcSide | null;
}
