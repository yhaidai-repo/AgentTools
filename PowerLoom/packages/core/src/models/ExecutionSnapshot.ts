import type { FlowDefinition } from "./FlowDefinition";

/** What an execution started from: its flow, the flow's version and the definition snapshot, with the names its nodes' titles are filled from. */
export interface ExecutionSnapshot {
  flowId: string;
  flowVersion: number;
  definition: FlowDefinition;
  /** The flow's name, as `{flow}` of a node's title (core's nodeTitleOf). */
  flowName: string;
  /** The task the execution runs for; null when it runs for a PBI. */
  itemId: string | null;
  /** The PBI the execution runs for, as it was started; null when it was started on a task. */
  pbiId: number | null;
}
