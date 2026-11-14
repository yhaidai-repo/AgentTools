import type { NodeChange } from "@xyflow/react";
import type { CanvasNode } from "@/models/CanvasNode";
import { insideFrame } from "./workspace";

/** A card's drag kept off its frame's top and left edges (lib/workspace insideFrame); a pipeline's own move is left as it is.
 *  Cards are the canvas nodes whose id carries their pipeline's prefix ("FL-1/review"). */
export function offFrameEdge(change: NodeChange<CanvasNode>): NodeChange<CanvasNode> {
  if (change.type !== "position" || !change.position || !change.id.includes("/")) {
    return change;
  }

  return { ...change, position: insideFrame(change.position) };
}
