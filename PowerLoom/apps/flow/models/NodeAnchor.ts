import type { Point } from "./Point";

/** A node's place inside its frame next to the exact definition position it was opened or saved with. */
export interface NodeAnchor {
  local: Point;
  definition: Point;
}
