import type { ApprovalMode, FlowPermission } from "@powerloom/core";
import { rejectedReason, waitingReason } from "./approvalReasons";
import type { FlowWorkerRule } from "./models/FlowWorkerRule";
import type { WorkerApproval } from "./models/WorkerApproval";

/** The rule for one worker from its edges of one mode (live or task), whose calls add up. An Auto flow allows them at once; an Ask flow
 *  once the user approved the worker for this execution, and the first call asks them. */
export function workerRuleOf(workerId: string, permissions: FlowPermission[], flowApproval: ApprovalMode, approval: WorkerApproval | undefined): FlowWorkerRule {
  // No edge of the mode leaves nothing to approve: the worker gets no call and nobody is asked.
  if (flowApproval === "auto" || permissions.length === 0) {
    return { workerId, maxCalls: callsOfEdges(permissions), refusal: null };
  }

  return approval ? askedRule(workerId, permissions, approval) : { workerId, maxCalls: 0, refusal: null, needsApproval: true };
}

function askedRule(workerId: string, permissions: FlowPermission[], approval: WorkerApproval): FlowWorkerRule {
  if (approval.decision === "approved") {
    return { workerId, maxCalls: callsOfEdges(permissions), refusal: null };
  }

  if (approval.decision === "open") {
    return { workerId, maxCalls: 0, refusal: waitingReason(approval.questionId), isAwaitingAnswer: true };
  }

  return { workerId, maxCalls: 0, refusal: rejectedReason(approval.questionId) };
}

function callsOfEdges(permissions: FlowPermission[]): number {
  return permissions.reduce((sum, permission) => sum + permission.maxCalls, 0);
}
