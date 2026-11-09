import type { SavedDefinition } from "./FlowDefinition";
import type { FlowSettings } from "./FlowSettings";
import type { Point } from "./Point";

/** A flow as the workspace draws it: its definition, where its group sits and the execution that runs now, if any. */
export interface WorkspaceFlow {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  definition: SavedDefinition;
  settings: FlowSettings;
  position: Point | null;
  runningExecutionId: string | null;
}
