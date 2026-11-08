import type { FlowExecution } from "@powerloom/core/src/models/FlowExecution";
import type { FlowExecutionRun } from "@powerloom/core/src/models/FlowExecutionRun";
import type { FlowExecutionStep } from "@powerloom/core/src/models/FlowExecutionStep";
import type { SavedDefinition } from "@/models/FlowDefinition";
import { executionProgress } from "./stepLooks";
import { agentUrl, pbiUrl, runUrl, taskUrl } from "./webUrl";

// What the pages send to the browser: the core models with dates as ISO strings and the web links already built
// (the server knows WEB_URL, the browser does not).

export interface StepView extends FlowExecutionStep {
  /** The task's page in Flow; null while the step has no task. */
  taskUrl: string | null;
  /** The task's latest run in Flow; null without a run. */
  runUrl: string | null;
  agentUrl: string;
}

export interface RunView extends Omit<FlowExecutionRun, "flowNodeId" | "startedAt" | "endedAt"> {
  /** The node the run belongs to: the one whose step holds its task, else the node the task carries. */
  nodeId: string | null;
  startedAt: string;
  endedAt: string | null;
  /** How long the run took, or has taken so far while it runs. */
  seconds: number;
  taskUrl: string;
  runUrl: string;
}

export interface TargetView {
  kind: FlowExecution["targetKind"];
  label: string;
  url: string;
  /** The web app's page (a PBI): it opens in a new tab; a task opens in Flow. */
  external: boolean;
}

export interface ExecutionView {
  id: string;
  flowId: string;
  flowName: string;
  flowVersion: number;
  status: FlowExecution["status"];
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  target: TargetView;
  definition: SavedDefinition;
  steps: StepView[];
  /** Every run of the execution's tasks, oldest first. */
  runs: RunView[];
  progress: { done: number; total: number };
}

export function executionViewOf(execution: FlowExecution, flowName: string, runs: readonly FlowExecutionRun[] = []): ExecutionView {
  return {
    id: execution.id,
    flowId: execution.flowId,
    flowName,
    flowVersion: execution.flowVersion,
    status: execution.status,
    error: execution.error,
    startedAt: execution.startedAt.toISOString(),
    finishedAt: execution.finishedAt?.toISOString() ?? null,
    target: targetOf(execution),
    definition: execution.definition,
    steps: execution.steps.map(stepViewOf),
    runs: runs.map((run) => runViewOf(run, execution)),
    progress: executionProgress(execution.steps),
  };
}

function stepViewOf(step: FlowExecutionStep): StepView {
  return {
    ...step,
    taskUrl: step.itemId ? taskUrl(step.itemId) : null,
    runUrl: step.lastRunId === null ? null : runUrl(step.lastRunId),
    agentUrl: agentUrl(step.agent),
  };
}

function runViewOf(run: FlowExecutionRun, execution: FlowExecution): RunView {
  const { flowNodeId, startedAt, endedAt, ...rest } = run;
  const step = execution.steps.find((candidate) => candidate.itemId === run.taskId);

  return {
    ...rest,
    nodeId: step?.nodeId ?? flowNodeId,
    startedAt: startedAt.toISOString(),
    endedAt: endedAt?.toISOString() ?? null,
    seconds: ((endedAt ?? new Date()).getTime() - startedAt.getTime()) / 1000,
    taskUrl: taskUrl(run.taskId),
    runUrl: runUrl(run.runId),
  };
}

export function targetOf(execution: Pick<FlowExecution, "targetKind" | "itemId" | "pbiId">): TargetView {
  if (execution.targetKind === "task" && execution.itemId) {
    return { kind: "task", label: execution.itemId, url: taskUrl(execution.itemId), external: false };
  }

  const pbiId = execution.pbiId ?? 0;

  return { kind: "pbi", label: `PBI-${pbiId}`, url: pbiUrl(pbiId), external: true };
}
