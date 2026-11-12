import { isPipeline } from "@/lib/workspace";
import type { CanvasNode } from "@/models/CanvasNode";
import { agentColorOf, type AgentColorSource } from "@powerloom/ui";

const FRAME_OUTLINE = "color-mix(in srgb, var(--accent) 35%, transparent)";
const NONE = "transparent";

/** The minimap's colours: a frame is a thin outline in the accent, an agent card a small fill in its agent's colour. */
export function minimapLooks(agentColors: readonly AgentColorSource[]) {
  return {
    nodeColor: (node: CanvasNode) => (isPipeline(node) ? NONE : agentColorOf(agentColors, node.data.agentId)),
    nodeStrokeColor: (node: CanvasNode) => (isPipeline(node) ? FRAME_OUTLINE : NONE),
  };
}
