import type { Point } from "./Point";

// A step's target as the renderer found it on the page: where the cursor goes, the selector its actions use (the
// scenario's own, or the tag on the field after an unlinked label) and whether the field takes only a whole value.
export interface FoundTarget {
  point: Point;
  selector: string;
  element: string;
  typesWhole: boolean;
}
