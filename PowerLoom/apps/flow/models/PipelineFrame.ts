import type { NodeAnchor } from "./NodeAnchor";
import type { Point } from "./Point";

/**
 * How a pipeline's nodes sit in its frame: a node's place in the frame is its definition position minus `origin` (the
 * smallest position minus the padding), so negative definition positions fit. A node not moved since it was opened or
 * saved keeps its exact definition position through `anchors` (by the node's own id), so floating point never edits a definition.
 */
export interface PipelineFrame {
  origin: Point;
  anchors: ReadonlyMap<string, NodeAnchor>;
}
