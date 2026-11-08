import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";

/** One row of the Run popover: what the flow runs for, with the id, title and kind the row shows. */
export interface RunPick {
  id: string;
  title: string;
  kind: string;
  target: FlowTarget;
}
