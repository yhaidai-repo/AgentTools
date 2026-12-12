import { isWorkerNode } from "@powerloom/core/src/flowPermissions";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowExecution } from "@powerloom/core/src/models/FlowExecution";
import type { FlowExecutionStep } from "@powerloom/core/src/models/FlowExecutionStep";
import type { RunView } from "./views";

// How an execution of an orchestrated flow reads: its entry is its one step, the other nodes are agents the entry may call.

/** A worker of an orchestrated flow without a task or a live session: a permission of the entry, not a step the execution waits for. */
export function isUncalledWorker(definition: FlowDefinition, step: Pick<FlowExecutionStep, "nodeId" | "itemId">, runs: readonly RunView[] = []): boolean {
  return step.itemId === null && isWorkerNode(definition, step.nodeId) && liveSessionsOf(runs, step.nodeId).length === 0;
}

/** The live sessions a Coordinator started that sit on this node: the runs of the node's own agent that another run asked. */
export function liveSessionsOf(runs: readonly RunView[], nodeId: string): RunView[] {
  return runs.filter((run) => run.isLiveSession && run.nodeId === nodeId);
}

/** The runs of the node's own task, without its live sessions. */
export function ownRunsOf(runs: readonly RunView[], nodeId: string): RunView[] {
  return runs.filter((run) => !run.isLiveSession && run.nodeId === nodeId);
}

/** What such a worker reads as. A live session gives it no task, so once the execution is over only the missing task is known. */
export function uncalledWorkerWords(executionStatus: FlowExecution["status"]): string {
  return executionStatus === "running" ? "may be called" : "no task";
}
