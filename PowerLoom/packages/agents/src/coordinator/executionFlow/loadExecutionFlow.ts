import type { UsageStore } from "@agenttools/usage";
import { entryNodeOf, flowApprovalOf, permissionsOf, readFlow, readFlowExecution, readFlowExecutionRuns, type FlowExecution, type FlowExecutionRun, type FlowExecutionStep } from "@powerloom/core";
import type { AgentDefinition } from "@agenttools/config";
import type { AgentDeps } from "../../models/AgentDeps";
import { reviewsOfExecution } from "../reviews/reviewScope";
import type { ReviewScopeTask } from "../reviews/models/ReviewScopeTask";
import type { ExecutionFlowBudget } from "./models/ExecutionFlowBudget";
import type { ExecutionFlowNode } from "./models/ExecutionFlowNode";
import type { ExecutionFlowStep } from "./models/ExecutionFlowStep";
import type { ExecutionFlowView } from "./models/ExecutionFlowView";

/** What the Coordinator's run reads of its whole flow, in one set of queries whatever the number of nodes and runs: the execution and its steps,
 *  the flow's name, the runs' results, the agents, the reviews of the PBI, the costs of the steps' latest runs and the budget left. Null when the
 *  execution or its entry can't be read. */
export async function loadExecutionFlow(deps: AgentDeps, executionId: string, task: ReviewScopeTask, budget: () => Promise<ExecutionFlowBudget>): Promise<ExecutionFlowView | null> {
  const execution = await readFlowExecution(deps.db, executionId, task.vault);
  const entry = execution ? entryNodeOf(execution.definition) : null;

  if (!execution || !entry) {
    return null;
  }

  const [flow, runs, agents, reviews, budgetLeft] = await Promise.all([readFlow(deps.db, execution.flowId, task.vault), readFlowExecutionRuns(deps.db, executionId), deps.config.list(), reviewsOfExecution(deps.db, task), budget()]);
  const costs = await costsOf(deps.usageStore, execution);

  return { executionId, flowName: flow?.name ?? execution.flowId, approval: flowApprovalOf(execution.definition), nodes: nodesOf(execution, runs, agents, costs), reviews, budget: budgetLeft };
}

/** The nodes connected to the entry, the entry first and then in the order its edges give (nearest first), each with its step. */
export function nodesOf(execution: FlowExecution, runs: readonly FlowExecutionRun[], agents: readonly AgentDefinition[], costs: ReadonlyMap<number, number>): ExecutionFlowNode[] {
  const { definition } = execution;
  const entry = entryNodeOf(definition)!;
  const permissions = permissionsOf(definition, entry.id);
  const orderedIds = [...new Set([entry.id, ...permissions.map((permission) => permission.node.id)])];

  return orderedIds.flatMap((id) => {
    const node = definition.nodes.find((candidate) => candidate.id === id);
    const leadsTo = [...new Set(permissions.filter((permission) => permission.from === id).map((permission) => permission.node.id))];
    const description = agents.find((agent) => agent.id === node?.agent)?.description ?? "";
    const step = id === entry.id ? null : stepOf(execution.steps.find((candidate) => candidate.nodeId === id), runs, costs);

    return node ? [{ id, title: node.title, agent: node.agent, kind: node.kind, description, isEntry: id === entry.id, leadsTo, step }] : [];
  });
}

function stepOf(step: FlowExecutionStep | undefined, runs: readonly FlowExecutionRun[], costs: ReadonlyMap<number, number>): ExecutionFlowStep {
  if (!step) {
    return { state: "not started", taskId: null, runId: null, costUsd: null, result: null };
  }

  return { state: stateOf(step), taskId: step.itemId, runId: step.lastRunId, costUsd: step.lastRunId === null ? null : costs.get(step.lastRunId) ?? null, result: resultOf(step, runs) };
}

// The step's task status in the words the prompt uses.
function stateOf(step: FlowExecutionStep): string {
  const states: Record<string, string> = { done: "done", answered: "done", "in-progress": "running", blocked: "blocked", open: "waiting", pending: "not started", skipped: "not started", cancelled: "cancelled", dismissed: "cancelled", deleted: "cancelled" };

  return states[step.status] ?? step.status;
}

// The first line of the latest result the step's task wrote, with its status: the one line the Coordinator needs to decide what to call next.
function resultOf(step: FlowExecutionStep, runs: readonly FlowExecutionRun[]): string | null {
  const latest = runs.filter((run) => run.taskId === step.itemId && run.parentRunId === null && run.resultBody !== null).at(-1);
  const line = latest?.resultBody?.split("\n").map((text) => text.trim()).find((text) => text !== "");

  return latest && line ? `${latest.resultStatus ?? "result"}: ${line}` : null;
}

// The cost of each step's latest run, in one read of the usage records since the execution began.
async function costsOf(usage: UsageStore, execution: FlowExecution): Promise<Map<number, number>> {
  const runIds = execution.steps.flatMap((step) => (step.lastRunId === null ? [] : [String(step.lastRunId)]));

  if (runIds.length === 0) {
    return new Map();
  }

  const records = await usage.records({ from: execution.startedAt, runIds });

  return new Map(records.map((record) => [Number(record.runId), record.costUsd]));
}
