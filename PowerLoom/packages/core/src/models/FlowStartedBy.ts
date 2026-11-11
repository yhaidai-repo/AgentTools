import type { RecordedFlowTrigger } from "@powerloom/db";

/** The sync event an execution was started by (a flow's trigger); an execution started by hand has none. */
export interface FlowStartedBy {
  trigger: RecordedFlowTrigger;
  /** What the event was about: the bug ids of a batch, a PBI or ADO task id, a pull request id. */
  subject: string;
}
