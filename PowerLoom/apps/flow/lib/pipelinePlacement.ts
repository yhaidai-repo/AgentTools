import type { CanvasNode } from "@/models/CanvasNode";
import type { Point } from "@/models/Point";
import { clearSpot } from "./overlaps";
import { FIRST_NODE_SPOT, frameRects, frameSize, pointBelowCanvas } from "./workspace";

// Where a new pipeline's frame goes. Dropped on empty canvas, its corner sits at the drop point, moved down only when it
// would cover another pipeline (the others never move for it); added without a point, it goes below every pipeline.
export function newPipelinePosition(nodes: readonly CanvasNode[], collapsed: ReadonlySet<string>, point: Point | null): Point {
  if (point === null) {
    return pointBelowCanvas(nodes);
  }

  const size = frameSize([{ position: FIRST_NODE_SPOT }]);

  return clearSpot({ id: "", x: point.x, y: point.y, ...size }, frameRects(nodes, collapsed));
}
