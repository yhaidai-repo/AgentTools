import type { ApprovalMode, FlowPermission } from "@powerloom/core";
import type { FlowWorkerRule } from "../flowWorkers/models/FlowWorkerRule";
import type { WorkerApproval } from "../flowWorkers/models/WorkerApproval";
import { workerRuleOf } from "../flowWorkers/workerRuleOf";

const TASK_REFUSAL = "its edge in this flow is in task mode, which takes no live session";

/** One live session rule per worker agent of the edges, which replace the Config's list; the caller itself is never a worker. */
export function sessionRulesOf(permissions: FlowPermission[], callerId: string, flowApproval: ApprovalMode, approvals: WorkerApproval[] = []): FlowWorkerRule[] {
  const workerIds = [...new Set(permissions.map((permission) => permission.node.agent))].filter((id) => id !== callerId);

  return workerIds.map((workerId) => sessionRuleOf(workerId, permissions, flowApproval, approvals));
}

function sessionRuleOf(workerId: string, permissions: FlowPermission[], flowApproval: ApprovalMode, approvals: WorkerApproval[]): FlowWorkerRule {
  const live = permissions.filter((permission) => permission.node.agent === workerId && permission.mode === "live");

  if (live.length === 0) {
    return { workerId, maxCalls: 0, refusal: TASK_REFUSAL };
  }

  return workerRuleOf(workerId, live, flowApproval, approvals.find((approval) => approval.workerId === workerId));
}
