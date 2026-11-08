import { isPipeline } from "@/lib/workspace";
import type { CanvasNode } from "@/models/CanvasNode";
import { agentColorIn } from "./PipelineContext";

const FRAME_OUTLINE = "color-mix(in srgb, var(--accent) 35%, transparent)";
const NONE = "transparent";

/** The minimap's colours: a frame is a thin outline in the accent, an agent card a small fill in its agent's colour. */
export function minimapLooks(agentOrder: readonly string[]) {
  return {
    nodeColor: (node: CanvasNode) => (isPipeline(node) ? NONE : agentColorIn(agentOrder, node.data.agentId)),
    nodeStrokeColor: (node: CanvasNode) => (isPipeline(node) ? FRAME_OUTLINE : NONE),
  };
}
