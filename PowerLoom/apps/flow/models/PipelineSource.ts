import type { SavedDefinition } from "./FlowDefinition";
import type { Point } from "./Point";

/** A saved flow as the workspace opens it. */
export interface PipelineSource {
  id: string;
  name: string;
  definition: SavedDefinition;
  position: Point | null;
}
