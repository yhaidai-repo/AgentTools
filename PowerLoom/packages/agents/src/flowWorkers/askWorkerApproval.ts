import type { FlowMarkers } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { TaskContext } from "../models/TaskContext";
import { commitCreatedTasks } from "../taskCreation/commitCreatedTasks";
import type { WorkerApprovalRequest } from "./models/WorkerApprovalRequest";
import { workerApprovalTask } from "./workerApprovalTask";

type ItemRow = typeof localItem.$inferSelect;

/** Writes the approval question at once, in a step of its own, so it stands even when the run is stopped before its commit; returns
 *  its id, null when nothing was created (a cancelled execution). */
export async function askWorkerApproval(context: TaskContext, task: ItemRow, runId: number, flow: FlowMarkers, request: WorkerApprovalRequest): Promise<string | null> {
  const { deps, agent } = context;
  const worker = await deps.config.get(request.workerId);
  const question = workerApprovalTask({
    taskId: task.id,
    askerLabel: agent.label,
    workerLabel: worker?.label ?? request.workerId,
    message: request.message,
    mark: { executionId: flow.flowExecutionId, nodeId: flow.flowNodeId, workerId: request.workerId },
  });
  const commitContext = { pbiId: task.pbiId, vault: task.vault, parentTaskId: task.id, agent: agent.id, runId, depth: 0, docsVault: task.vault, flow };
  const [id] = await commitCreatedTasks(deps.db, deps.powerloomUrl, { rootRunId: runId, stepKey: `worker-approval:${request.workerId}` }, commitContext, [question]);

  return id ?? null;
}
