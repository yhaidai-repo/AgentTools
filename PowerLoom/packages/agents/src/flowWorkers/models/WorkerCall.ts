import type { FlowWorkerRule } from "./FlowWorkerRule";

// A task for a worker of an orchestrated flow: the node it is for and what the node's task-mode edges allow.
export interface WorkerCall {
  nodeId: string;
  rule: FlowWorkerRule;
}
