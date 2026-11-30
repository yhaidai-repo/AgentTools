import type { FlowKind } from "@powerloom/core/src/models/FlowKind";
import type { FlowSettings } from "./FlowSettings";
import type { RunningExecution } from "./RunningExecution";

/** A pipeline as its header shows it. */
export interface PipelineView {
  id: string;
  name: string;
  settings: FlowSettings;
  kind: FlowKind;
  /** How many other saved flows of the vault have the same trigger: each event starts a paid run per flow. */
  sharedTrigger: number;
  saved: boolean;
  dirty: boolean;
  /** Why the schedule cannot be saved yet (its cron is not one the server takes); null while it can. */
  scheduleProblem: string | null;
  /** The trigger (its filter or schedule too) differs from what is saved: the chip says so, since the flow still runs by the saved one. */
  triggerUnsaved: boolean;
  busy: boolean;
  problems: string[];
  collapsed: boolean;
  /** How many agents the pipeline holds: a collapsed header says it, since the cards are hidden. */
  agentCount: number;
  runningExecutionId: string | null;
  /** The running execution and its pill, for the header's chip. */
  running: RunningExecution | null;
  /** One of its nodes is selected: the frame and the header's controls show as on hover. */
  selected: boolean;
}
