import { approvalOf, assigneeOfAgent, callNodeFor, callRound, flowRunConfigOf, loopOfNode, readExecutionSnapshot, readExecutionTargetModel, type FlowAgentNode, type ExecutionSnapshot, type RunModel } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { inheritedRound } from "./taskFlowData";
import { nodeKeyOf } from "./flowCalls";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { TaskTarget } from "./models/TaskTarget";

const IMPLEMENT_KIND = "implement";

/** How an agent task is placed in its flow execution: `spec` is what PowerLoom decides the database part with, null outside one (a plain task). */
export interface FlowPlacementPlan {
  spec: object | null;
}

export function placementKindOf(plan: FlowPlacementPlan): "free" | "placed" {
  return plan.spec === null ? "free" : "placed";
}

// The calls of the creating node (its edges out, required and optional) say which node a task of the target's kind is for. What is
// decided from the flow's definition (the node, its round, its key, its predecessors, whether the sender's approval is asked) is
// decided here; what depends on the tasks that exist when the step writes (is the node's task open, which predecessor tasks exist,
// which review the sender handed on) PowerLoom decides under the node's lock (ItemPlacement). A node in a loop has a task per round
// (callRound): past the loop's maximum the call is refused with an error that says so, whatever the sender's run config allowed.
export async function flowSpecOf(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, target: TaskTarget): Promise<FlowPlacementPlan> {
  const flow = context.flow;
  const snapshot = flow ? await readExecutionSnapshot(db, flow.flowExecutionId) : null;
  const node = flow && snapshot ? callNodeFor(snapshot.definition, flow.flowNodeId, target.kind) : null;

  if (!flow || !snapshot || !node) {
    return { spec: null };
  }

  const model = await inheritedModelData(db, context, task, flow.flowExecutionId);
  const notNodeData = { ...inheritedRound(context), ...model.notNode };

  if (target.scope === "global") {
    return { spec: { joins: false, nodeKey: "", predecessorKeys: [], approvalFromTaskId: null, nodeAssignee: assigneeOfAgent(node.agent), nodeData: model.node, notNodeData } };
  }

  const { round, refusal } = callRound(snapshot.definition, flow.flowNodeId, node.id, flow.flowRound ?? 1);

  if (refusal) {
    throw new Error(refusal);
  }

  const sender = snapshot.definition.nodes.find((candidate) => candidate.id === flow.flowNodeId);
  const asksApproval = sender !== undefined && approvalOf(snapshot.definition, sender) === "ask";

  return {
    spec: {
      joins: true,
      nodeKey: nodeKeyOf(flow.flowExecutionId, node.id, round),
      predecessorKeys: predecessorKeys(snapshot, flow.flowExecutionId, flow.flowNodeId, node.id, round),
      approvalFromTaskId: asksApproval ? context.parentTaskId : null,
      nodeAssignee: assigneeOfAgent(node.agent),
      nodeData: { ...nodeMarkers(snapshot, node, flow.flowExecutionId, round, task), ...model.node },
      notNodeData,
    },
  };
}

// A task placed in a flow without a model of its creator's inherits the execution's target task's, as a node's task, so a cheap choice made
// for one step doesn't travel down the flow or into a loop's next round; a task the flow doesn't take as a node's keeps the creating task's.
async function inheritedModelData(db: PowerLoomDb, context: TaskCommitContext, task: CreatedTask, executionId: string): Promise<{ node: { runModel?: RunModel }; notNode: { runModel?: RunModel } }> {
  if (task.runModel) {
    return { node: {}, notNode: {} };
  }

  const target = await readExecutionTargetModel(db, executionId);

  return { node: target ? { runModel: target } : {}, notNode: context.runModel ? { runModel: context.runModel } : {} };
}

// The node's other required predecessors: the node waits for their tasks (fan-in). A predecessor in the node's own loop is the one of the node's round.
function predecessorKeys(snapshot: ExecutionSnapshot, executionId: string, senderNodeId: string, nodeId: string, round: number | null): string[] {
  const loop = loopOfNode(snapshot.definition, nodeId);

  return snapshot.definition.edges
    .filter((edge) => edge.kind === "required" && edge.to === nodeId && edge.from !== senderNodeId)
    .map((edge) => nodeKeyOf(executionId, edge.from, loop?.nodes.includes(edge.from) ? round : null));
}

/** What makes the created task the node's own (the backend's FlowTaskData.Markers): execution, node, flow, key and the node's run config. */
function nodeMarkers(snapshot: ExecutionSnapshot, node: FlowAgentNode, executionId: string, round: number | null, _task: CreatedTask): object {
  const markers = {
    flowNodeId: node.id,
    flowId: snapshot.flowId,
    flowVersion: snapshot.flowVersion,
    key: nodeKeyOf(executionId, node.id, round),
    runConfig: flowRunConfigOf(snapshot.definition, node, round ?? 1),
    ...(round === null ? {} : { flowRound: round }),
  };

  return node.kind === IMPLEMENT_KIND ? { ...markers, readsReview: true } : markers;
}
