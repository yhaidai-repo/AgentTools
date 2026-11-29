import type { ApprovalMode, FlowPermission } from "@powerloom/core";
import type { FlowWorkerRule } from "../flowWorkers/models/FlowWorkerRule";
import type { WorkerApproval } from "../flowWorkers/models/WorkerApproval";
import { workerRuleOf } from "../flowWorkers/workerRuleOf";

/** One live session rule per worker agent of the edges, which replace the Config's list; the caller itself is never a worker. */
export function sessionRulesOf(permissions: FlowPermission[], callerId: string, flowApproval: ApprovalMode, approvals: WorkerApproval[] = []): FlowWorkerRule[] {
  const workerIds = [...new Set(permissions.map((permission) => permission.node.agent))].filter((id) => id !== callerId);

  return workerIds.map((workerId) => workerRuleOf(workerId, flowApproval, approvals.find((approval) => approval.workerId === workerId)));
}
