import { HANDOFF_CONTEXT_KEY, ITEM_TEXT_LIMITS, PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION, nodeTitleOf, permissionForm, type FlowAgentNode, type NodeTitleNames, type WorkerHandOffMark } from "@powerloom/core";
import type { ItemSpecInput } from "./commitCreatedTasks";
import { flowData, flowExecutionIdOf, inheritedRound } from "./taskFlowData";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

const TITLE_MAX = 120;

/** What the hold is written from: the task the hand-off would have written (`item`) and the pieces only the commit knows. */
export interface WorkerHandOffHoldInput {
  context: TaskCommitContext;
  task: CreatedTask;
  node: FlowAgentNode;
  /** What the node's title is filled from. */
  names: NodeTitleNames;
  item: ItemSpecInput;
  alias: string;
  vault: string | null;
  /** The hand-off's package as the next agent would read it, shown on the item page as Context; null for a task_create call. */
  packageMarkdown: string | null;
}

/**
 * The question that holds a worker's hand-off to another node of an orchestrated flow (user decision 2026-11-30): in place of the next
 * worker's task it is written open, with two buttons and no recommendation or default, so nothing answers it by itself. Its mark carries the task
 * as the hand-off would have written it; PowerLoom writes that task when the hand-off is approved, as the flow's Coordinator on Auto or a
 * person on Ask, and leaves it unwritten when it is rejected.
 */
export function workerHandOffHold({ context, task, node, names, item, alias, vault, packageMarkdown }: WorkerHandOffHoldInput): ItemSpecInput {
  const flow = context.flow!;
  const step = nodeTitleOf(node, names);
  const mark: WorkerHandOffMark = {
    executionId: flow.flowExecutionId,
    fromTaskId: context.parentTaskId,
    fromNodeId: flow.flowNodeId,
    toNodeId: node.id,
    toAgent: node.agent,
    toKind: node.kind,
    runId: context.runId,
    item: { ...item, alias: null },
  };
  const data = { why: task.reason, options: [PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION], form: permissionForm(), workerHandOff: mark, ...(packageMarkdown ? { [HANDOFF_CONTEXT_KEY]: packageMarkdown } : {}), ...flowData(context), ...inheritedRound(context) };

  return {
    alias, prefix: "Q", pbiId: context.pbiId, kind: "question", vault, parentId: context.parentTaskId, flowExecutionId: flowExecutionIdOf(context),
    title: `Start ${step}: ${task.title}`.slice(0, TITLE_MAX), status: "open", assignee: "human", body: `${context.agent} hands on to ${node.agent} (${step}): ${task.goal}`.slice(0, ITEM_TEXT_LIMITS.question),
    data, output: true, createdByRun: true, handoff: null, autoAnswer: null,
  };
}
