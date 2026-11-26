import { readFlowWorkerTasks, readOpenWorkerApprovals, type FlowWorkerTask, type OpenWorkerApproval, type RunAgentSessionView } from "@powerloom/core";
import { workerNodeIdsOf } from "@powerloom/core/src/flowPermissions";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { PowerLoomDb } from "@powerloom/db";
import type { CoordinationWorker } from "@/models/CoordinationWorker";
import type { CoordinationWorkerStatus } from "@/models/CoordinationWorkerStatus";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import { runTone, stepTone } from "./stepLooks";
import { runUrl, taskUrl } from "./webUrl";

// A task that holds the execution open: Cancel stops a run in progress and closes any of these.
const CANCELLABLE: readonly FlowWorkerTask["status"][] = ["open", "in-progress", "blocked"];

// The execution page's worker list in Coordination: each live agent session of the execution's runs by its latest message, each task of a
// worker node, and each approval question still open. Only the execution's own workers; Cancel for a running session and for a task
// that isn't closed.
export async function loadExecutionWorkers(db: PowerLoomDb, executionId: string, definition: FlowDefinition, groups: readonly ExecutionCoordinationGroup[]): Promise<CoordinationWorker[]> {
  const workerNodeIds = workerNodeIdsOf(definition);
  const [tasks, approvals] = await Promise.all([readFlowWorkerTasks(db, executionId, workerNodeIds), openApprovalsOf(db, executionId, workerNodeIds)]);
  const sessions = latestTurnsOf(groups.flatMap((group) => group.agentSessions));
  const agents = new Map(definition.nodes.map((node) => [node.id, node.agent]));

  return [
    ...sessions.map(sessionWorkerOf),
    ...tasks.map((task) => taskWorkerOf(task, agents.get(task.nodeId) ?? task.nodeId)),
    ...approvals.map(approvalWorkerOf),
  ];
}

// Only the calls of an orchestrated flow ask for approval.
async function openApprovalsOf(db: PowerLoomDb, executionId: string, workerNodeIds: readonly string[]): Promise<OpenWorkerApproval[]> {
  return workerNodeIds.length === 0 ? [] : readOpenWorkerApprovals(db, executionId);
}

// A session's messages are runs of their own, oldest first: the session stands where its latest one does.
function latestTurnsOf(turns: readonly RunAgentSessionView[]): RunAgentSessionView[] {
  return [...new Map(turns.map((turn) => [`${turn.parentRunId}-${turn.threadRootRunId}`, turn])).values()];
}

function sessionWorkerOf(turn: RunAgentSessionView): CoordinationWorker {
  const status = sessionStatusOf(turn);
  const cancel = status === "running" ? { kind: "session" as const, runId: turn.runId } : null;

  return { key: `run-${turn.runId}`, agent: turn.worker, status, href: runUrl(turn.runId), label: `RUN-${turn.runId}`, cancel };
}

// A stopped worker keeps what it had recorded, so Stop is said before its answer.
function sessionStatusOf(turn: RunAgentSessionView): CoordinationWorkerStatus {
  if (turn.outcome === "running") {
    return "running";
  }

  if (turn.outcome === "aborted") {
    return "stopped";
  }

  if (turn.fullAnswer !== null) {
    return "answered";
  }

  return turn.outcome === "success" ? "done" : "failed";
}

function taskWorkerOf(task: FlowWorkerTask, agent: string): CoordinationWorker {
  const cancel = CANCELLABLE.includes(task.status) ? { kind: "task" as const, taskId: task.taskId } : null;

  return { key: `task-${task.taskId}`, agent, status: taskStatusOf(task), href: taskUrl(task.taskId), label: task.taskId, cancel };
}

// A stopped run leaves its task blocked, so the latest run says whether it was stopped or failed.
function taskStatusOf(task: FlowWorkerTask): CoordinationWorkerStatus {
  const tone = stepTone(task.status);

  if (tone === "running" || tone === "done") {
    return tone;
  }

  if (tone === "cancelled" || task.latestOutcome === "aborted") {
    return "stopped";
  }

  if (task.latestOutcome !== null && runTone(task.latestOutcome) === "failed") {
    return "failed";
  }

  return tone === "blocked" ? "blocked" : "queued";
}

function approvalWorkerOf(approval: OpenWorkerApproval): CoordinationWorker {
  return { key: `approval-${approval.questionId}`, agent: approval.workerId, status: "waiting for approval", href: taskUrl(approval.questionId), label: approval.questionId, cancel: null };
}
