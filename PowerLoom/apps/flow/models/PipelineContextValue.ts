import type { PipelineActions } from "./PipelineActions";
import type { PipelineView } from "./PipelineView";

/** What the workspace hands to its pipeline groups: every pipeline's view and the actions of the headers. */
export interface PipelineContextValue {
  views: ReadonlyMap<string, PipelineView>;
  actions: PipelineActions;
  /** Every stored agent's id in the config's order: an agent node's colour is its slot here. */
  agentOrder: readonly string[];
}
