import type { ApprovalMode } from "@powerloom/core";
import { rejectedReason, waitingReason } from "./approvalReasons";
import type { FlowWorkerRule } from "./models/FlowWorkerRule";
import type { WorkerApproval } from "./models/WorkerApproval";

/** The rule for one worker of the flow's edges, for live sessions and tasks alike. An Auto flow allows its calls at once; an Ask flow
 *  once the user approved the worker for this execution, and the first call asks them. */
export function workerRuleOf(workerId: string, flowApproval: ApprovalMode, approval: WorkerApproval | undefined): FlowWorkerRule {
  if (flowApproval === "auto") {
    return { workerId, refusal: null };
  }

  return approval ? askedRule(workerId, approval) : { workerId, refusal: null, needsApproval: true };
}

function askedRule(workerId: string, approval: WorkerApproval): FlowWorkerRule {
  if (approval.decision === "approved") {
    return { workerId, refusal: null };
  }

  if (approval.decision === "open") {
    return { workerId, refusal: waitingReason(approval.questionId), isAwaitingAnswer: true };
  }

  return { workerId, refusal: rejectedReason(approval.questionId) };
}
