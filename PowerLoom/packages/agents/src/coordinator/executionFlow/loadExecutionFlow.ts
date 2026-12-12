import type { AgentDefinition } from "@agenttools/config";
import type { UsageStore } from "@agenttools/usage";
import { entryNodeOf, flowApprovalOf, nodeTitleNamesOf, nodeTitleOf, permissionsOf, readFlowExecution, type FlowExecution, type FlowExecutionStep, type NodeTitleNames } from "@powerloom/core";
import type { AgentDeps } from "../../models/AgentDeps";
import type { ReviewScopeTask } from "../reviews/models/ReviewScopeTask";
import { reviewsOfExecution } from "../reviews/reviewScope";
import type { ExecutionFlowBudget } from "./models/ExecutionFlowBudget";
import type { ExecutionFlowNode } from "./models/ExecutionFlowNode";
import type { ExecutionFlowStep } from "./models/ExecutionFlowStep";
import type { ExecutionFlowView } from "./models/ExecutionFlowView";
import type { StepResult } from "./models/StepResult";
import { readFlowName, readStepResults } from "./readStepResults";

/** What the Coordinator's run reads of its whole flow, in a fixed set of queries whatever the number of nodes and runs: the execution and its
 *  steps, the flow's name, the latest run of each step's task with the first line of its result, the agents, the reviews of the PBI, the costs
 *  of those runs and the budget left. Null when the execution or its entry can't be read. */
export async function loadExecutionFlow(deps: AgentDeps, executionId: string, task: ReviewScopeTask, budget: () => Promise<ExecutionFlowBudget>): Promise<ExecutionFlowView | null> {
  const execution = await readFlowExecution(deps.db, executionId, task.vault);
  const entry = execution ? entryNodeOf(execution.definition) : null;

  if (!execution || !entry) {
    return null;
  }

  const taskIds = execution.steps.flatMap((step) => (step.itemId === null ? [] : [step.itemId]));
  const [name, results, agents, reviews, budgetLeft] = await Promise.all([readFlowName(deps.db, execution.flowId, task.vault), readStepResults(deps.db, taskIds), deps.config.list(), reviewsOfExecution(deps.db, task), budget()]);
  const costs = await costsOf(deps.usageStore, execution, [...results.values()]);

  const flowName = name ?? execution.flowId;

  return { executionId, flowName, approval: flowApprovalOf(execution.definition), nodes: nodesOf(execution, nodeTitleNamesOf(execution, flowName), results, agents, costs), reviews, budget: budgetLeft };
}

/** The nodes connected to the entry, the entry first and then in the order its edges give (nearest first), each with its step and its title filled from `names`. */
export function nodesOf(execution: FlowExecution, names: NodeTitleNames, results: ReadonlyMap<string, StepResult>, agents: readonly AgentDefinition[], costs: ReadonlyMap<number, number>): ExecutionFlowNode[] {
  const { definition } = execution;
  const entry = entryNodeOf(definition)!;
  const permissions = permissionsOf(definition, entry.id);
  const orderedIds = [...new Set([entry.id, ...permissions.map((permission) => permission.node.id)])];

  return orderedIds.flatMap((id) => {
    const node = definition.nodes.find((candidate) => candidate.id === id);
    const leadsTo = [...new Set(permissions.filter((permission) => permission.from === id).map((permission) => permission.node.id))];
    const description = agents.find((agent) => agent.id === node?.agent)?.description ?? "";
    const step = id === entry.id ? null : stepOf(execution.steps.find((candidate) => candidate.nodeId === id), results, costs);

    return node ? [{ id, title: nodeTitleOf(node, names), agent: node.agent, kind: node.kind, description, isEntry: id === entry.id, leadsTo, step }] : [];
  });
}

function stepOf(step: FlowExecutionStep | undefined, results: ReadonlyMap<string, StepResult>, costs: ReadonlyMap<number, number>): ExecutionFlowStep {
  if (!step) {
    return { state: "not started", taskId: null, runId: null, costUsd: null, result: null };
  }

  const latest = step.itemId === null ? undefined : results.get(step.itemId);
  const runId = latest?.runId ?? step.lastRunId;

  return { state: stateOf(step), taskId: step.itemId, runId, costUsd: runId === null ? null : costs.get(runId) ?? null, result: resultOf(latest) };
}

// The step's task status in the words the prompt uses.
function stateOf(step: FlowExecutionStep): string {
  const states: Record<string, string> = { done: "done", answered: "done", "in-progress": "running", blocked: "blocked", open: "waiting", pending: "not started", skipped: "not started", cancelled: "cancelled", dismissed: "rejected", deleted: "cancelled" };

  return states[step.status] ?? step.status;
}

// The first line of the latest run's result with its status: the one line the Coordinator needs to decide what to call next.
function resultOf(latest: StepResult | undefined): string | null {
  return latest?.firstLine ? `${latest.resultStatus ?? "result"}: ${latest.firstLine}` : null;
}

// The cost of each step's latest run, in one read of the usage records since the execution began.
async function costsOf(usage: UsageStore, execution: FlowExecution, latest: readonly StepResult[]): Promise<Map<number, number>> {
  const runIds = latest.map((result) => String(result.runId));

  if (runIds.length === 0) {
    return new Map();
  }

  const records = await usage.records({ from: execution.startedAt, runIds });

  return new Map(records.map((record) => [Number(record.runId), record.costUsd]));
}
