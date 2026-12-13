import { runWallMs } from "@powerloom/core/src/agentStats/runWallTime";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import type { FlowExecution } from "@powerloom/core/src/models/FlowExecution";
import type { FlowExecutionBug } from "@powerloom/core/src/models/FlowExecutionBug";
import type { FlowExecutionRun } from "@powerloom/core/src/models/FlowExecutionRun";
import type { FlowExecutionStep } from "@powerloom/core/src/models/FlowExecutionStep";
import type { FlowLoopRounds } from "@powerloom/core/src/models/FlowLoopRounds";
import type { PersonItem } from "@powerloom/core/src/models/PersonItem";
import type { RetiredFollowUp } from "@powerloom/core/src/models/RetiredFollowUp";
import type { WorkTotals } from "@powerloom/ui";
import type { SavedDefinition } from "@/models/FlowDefinition";
import type { ExecutionProgress } from "@/models/ExecutionProgress";
import { executionLabelOf } from "./executionLabel";
import { startedByLabel } from "./flowSettings";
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

export interface RunView extends Omit<FlowExecutionRun, "flowNodeId" | "startedAt" | "endedAt" | "resultBody" | "resultItemsBody"> {
  /** The node the run belongs to: the one whose step holds its task, else the node the task carries; a live session sits on the node of its own agent. */
  nodeId: string | null;
  /** The run that asked, for a live session; null for a task's run. */
  askedByRunId: number | null;
  /** The result texts: left out when the page was read without bodies. */
  resultBody?: string | null;
  resultItemsBody?: string | null;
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
}

/** A bug found inside an execution, linked to its page in Flow. */
export interface BugView extends FlowExecutionBug {
  url: string;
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
  /** What it runs for, as its heading says it (executionLabelOf). */
  title: string;
  definition: SavedDefinition;
  steps: StepView[];
  /** Per loop of the flow: the round reached, the maximum passes and why it ended (core's FlowExecution.loops). */
  loops: FlowLoopRounds[];
  /** Every run of the execution's tasks, oldest first. */
  runs: RunView[];
  progress: ExecutionProgress;
  /** What the runs of its tasks spent in all; a run in progress is not counted yet. */
  usage: WorkTotals;
  /** "New bug 12345" (the sync event that started it) or "Re-run of FX-1"; null for a run by hand. */
  startedBy: string | null;
  /** The execution that started this one over; null while none did. */
  startedOverAs: string | null;
  /** The bugs found by its tasks, which the execution handles through its calls. */
  bugs: BugView[];
  /** What its open tasks say about it (core's FlowExecution.attention): the pill's waits for you or blocked. */
  attention: ExecutionAttention;
  /** The open fact proposals of the execution (core's FlowExecution.factsToConfirm): they need your answer and hold nothing; left out: none. */
  factsToConfirm?: PersonItem[];
  /** The agents' own follow-up tasks the execution cancelled because its steps do their work (core's FlowExecution.retiredFollowUps); read for the execution page alone. */
  retiredFollowUps?: RetiredFollowUp[];
  /** The title of the item attention.waitingForItemId names, for the card's header; null or left out without one. */
  waitingTitle?: string | null;
  /** Changes when one of the execution's agent sessions or items does (core's readCoordinationSignature); read for the execution page alone. */
  coordinationSignature?: string | null;
}

export function executionViewOf(execution: FlowExecution, flowName: string, usage: WorkTotals, runs: readonly FlowExecutionRun[] = [], bugs: readonly FlowExecutionBug[] = []): ExecutionView {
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
    title: titleOf(execution),
    definition: execution.definition,
    steps: execution.steps.map(stepViewOf),
    loops: execution.loops,
    runs: runs.map((run) => runViewOf(run, execution)),
    progress: executionProgress(execution.steps),
    usage,
    startedBy: startedByLabel(execution.startedBy, execution.startedOverFrom),
    startedOverAs: execution.startedOverAs,
    bugs: bugs.map((found) => ({ ...found, url: pbiUrl(found.adoId) })),
    attention: execution.attention,
    factsToConfirm: execution.factsToConfirm,
    retiredFollowUps: execution.retiredFollowUps,
  };
}

// Without a PBI the task names it: its title, or its id once the task is gone.
function titleOf(execution: FlowExecution): string {
  return executionLabelOf({ pbiId: execution.pbiId, pbiTitle: execution.pbiTitle, taskLabel: execution.targetTitle ?? execution.itemId ?? "" });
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
    nodeId: nodeIdOf(run, execution, step?.nodeId ?? flowNodeId),
    askedByRunId: run.parentRunId,
    startedAt: startedAt.toISOString(),
    endedAt: endedAt?.toISOString() ?? null,
    seconds: runWallMs({ startedAt, endedAt }, new Date()) / 1000,
    taskUrl: taskUrl(run.taskId),
    runUrl: runUrl(run.runId),
  };
}

function nodeIdOf(run: FlowExecutionRun, execution: FlowExecution, askerNodeId: string | null): string | null {
  if (!run.isLiveSession) {
    return askerNodeId;
  }

  return execution.definition.nodes.find((node) => node.agent === run.agent)?.id ?? askerNodeId;
}

export function targetOf(execution: Pick<FlowExecution, "targetKind" | "itemId" | "pbiId">): TargetView {
  if (execution.targetKind === "task" && execution.itemId) {
    return { kind: "task", label: execution.itemId, url: taskUrl(execution.itemId) };
  }

  const pbiId = execution.pbiId ?? 0;

  return { kind: "pbi", label: `PBI-${pbiId}`, url: pbiUrl(pbiId) };
}
