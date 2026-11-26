import type { FlowWorkerTarget } from "./FlowWorkerTarget";

export interface CancelFlowWorkerInput {
  executionId: string;
  worker: FlowWorkerTarget;
}
