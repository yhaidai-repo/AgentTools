import { countWorkerCalls } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { TaskContext } from "../models/TaskContext";
import { askWorkerApproval } from "./askWorkerApproval";
import { FlowWorkers } from "./FlowWorkers";
import { orchestratedCallerOf } from "./orchestratedCallerOf";
import { readNodeTaskSlot } from "./readNodeTaskSlot";
import { readOpenCalls } from "./readOpenCalls";
import { readWorkerApprovals } from "./readWorkerApprovals";
import { WorkerApprovalDesk } from "./WorkerApprovalDesk";

type ItemRow = typeof localItem.$inferSelect;

/** The run's workers when its task belongs to an orchestrated flow, whose edges bound it. Null for any other task. */
export async function openFlowWorkers(context: TaskContext, task: ItemRow, runId: number, commitRootRunId = runId): Promise<FlowWorkers | null> {
  const caller = await orchestratedCallerOf(context.deps.db, task);

  if (!caller) {
    return null;
  }

  const approvals = await readWorkerApprovals(context.deps.db, caller.markers);
  const open = approvals.filter((approval) => approval.decision === "open").map((approval) => approval.questionId);
  const desk = new WorkerApprovalDesk(open, (request) => askWorkerApproval(context, task, runId, caller.markers, request));

  const readSlot = (assignee: string) => readNodeTaskSlot(context.deps.db, caller, assignee);
  const countStoredCalls = (nodeId: string) => countWorkerCalls(context.deps.db, { executionId: caller.markers.flowExecutionId, callerTaskId: task.id, nodeId, commitRootRunId });

  const openCalls = () => readOpenCalls(context.deps.db, caller);

  return new FlowWorkers(context.agent.id, caller, approvals, desk, readSlot, countStoredCalls, openCalls, await openCalls());
}
