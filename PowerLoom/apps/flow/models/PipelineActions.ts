import type { FlowSettings } from "./FlowSettings";
import type { PopoverAnchor } from "./PopoverAnchor";

/** What a pipeline's header can do; the workspace answers each one for the pipeline it names. */
export interface PipelineActions {
  rename(id: string, name: string): void;
  /** Changes the flow's trigger or approval; saved with the pipeline. */
  setSettings(id: string, changes: Partial<FlowSettings>): void;
  save(id: string): void;
  /** Back to the last saved state: name, nodes, positions and edges. */
  revert(id: string): void;
  /** Opens the Run popover under `anchor`, the ▶ that was pressed. */
  run(id: string, anchor: PopoverAnchor): void;
  toggleCollapsed(id: string): void;
  remove(id: string): void;
  focus(id: string): void;
}
