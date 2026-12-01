import type { FlowMarkers } from "@powerloom/core";
import type { TaskCommitContext } from "./models/TaskCommitContext";

// A task created inside a flow execution carries the execution (the item's column, `flowExecutionId` of the spec) and the node (its data) of the
// task that created it (PowerLoom Flow phase 2): the Flow app shows it with the execution, and the engine waits for it to close before the
// execution is done.
export function flowData(context: TaskCommitContext): Partial<Pick<FlowMarkers, "flowNodeId">> {
  return context.flow ? { flowNodeId: context.flow.flowNodeId } : {};
}

// The key of the node whose task this is (`data.key`); a task that only inherited the flow's markers has none.
export function flowKeyOf(task: { data: unknown }): string | null {
  const key = (task.data as { key?: unknown } | null)?.key;

  return typeof key === "string" ? key : null;
}

export function flowExecutionIdOf(context: TaskCommitContext): string | null {
  return context.flow?.flowExecutionId ?? null;
}

// The node and round a task carries on from a flow task without being the node's own task (no key), e.g. a refinement's follow-up.
export function inheritedFlowMarkers(flow: FlowMarkers | null | undefined): Partial<Pick<FlowMarkers, "flowNodeId" | "flowRound">> {
  if (!flow) {
    return {};
  }

  return flow.flowRound ? { flowNodeId: flow.flowNodeId, flowRound: flow.flowRound } : { flowNodeId: flow.flowNodeId };
}

// A task created for something other than a node of the flow (a plain task, a human task or a question under a loop's node) stays in the round of the task that made it.
export function inheritedRound(context: TaskCommitContext): { flowRound?: number } {
  return context.flow?.flowRound ? { flowRound: context.flow.flowRound } : {};
}
