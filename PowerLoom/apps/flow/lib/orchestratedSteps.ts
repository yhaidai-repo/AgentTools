import { isWorkerNode } from "@powerloom/core/src/flowPermissions";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowExecution } from "@powerloom/core/src/models/FlowExecution";
import type { FlowExecutionStep } from "@powerloom/core/src/models/FlowExecutionStep";

// How an execution of an orchestrated flow reads: its entry is its one step, the other nodes are agents the entry may call.

/** A worker of an orchestrated flow without a task: a permission of the entry, not a step the execution waits for. */
export function isUncalledWorker(definition: FlowDefinition, step: Pick<FlowExecutionStep, "nodeId" | "itemId">): boolean {
  return step.itemId === null && isWorkerNode(definition, step.nodeId);
}

/** What such a worker reads as. A live session gives it no task, so once the execution is over only the missing task is known. */
export function uncalledWorkerWords(executionStatus: FlowExecution["status"]): string {
  return executionStatus === "running" ? "may be called" : "no task";
}
