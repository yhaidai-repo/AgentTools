import type { FlowMarkers } from "@powerloom/core";
import type { TaskCommitContext } from "./models/TaskCommitContext";

// A task created inside a flow execution carries the execution and the node of the task that created it (PowerLoom Flow
// phase 2): the Flow app shows it with the execution, and the engine waits for it to close before the execution is done.
export function flowData(context: TaskCommitContext): Partial<FlowMarkers> {
  return context.flow ? { flowExecutionId: context.flow.flowExecutionId, flowNodeId: context.flow.flowNodeId } : {};
}

// A task created for something other than a node of the flow (a plain task, a human task or a question under a loop's node) stays in the round of the task that made it.
export function inheritedRound(context: TaskCommitContext): { flowRound?: number } {
  return context.flow?.flowRound ? { flowRound: context.flow.flowRound } : {};
}
