import type { SavedDefinition } from "./FlowDefinition";
import type { FlowSettings } from "./FlowSettings";

/** What a pipeline looked like when it was last saved (or opened); the dirty check compares against it. */
export interface SavedSnapshot {
  name: string;
  definition: SavedDefinition;
  settings: FlowSettings;
}
