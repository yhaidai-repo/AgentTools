import { PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION, permissionForm, type ActionApprovalMark } from "@powerloom/core";
import type { CreatedTask } from "../../taskCreation/models/CreatedTask";
import { USER } from "../../taskCreation/taskTargets";
import type { ApprovalCall } from "../models/ApprovalCall";
import { approvalDetails, approvalGoal, approvalReason, approvalTitle } from "./approvalTexts";

/** The question a person answers before a run's call of a user action: two buttons, no recommendation and no default, so
 *  only a person answers it. An ask hand-off holds the task until it closes; gate none, so a dismissal releases it too. */
export function actionApprovalTask(agentLabel: string, call: ApprovalCall, mark: ActionApprovalMark): CreatedTask {
  return {
    assignee: USER, kind: "question",
    title: approvalTitle(call),
    goal: approvalGoal(agentLabel, call, `for ${mark.taskId}`),
    doneWhen: "Approve or Reject is chosen", outOfScope: null, effort: "lookup",
    reason: approvalReason(call.action),
    evidence: [], blocking: true, dependsOn: [], options: [PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION], recommended: null,
    steps: [], form: permissionForm(), docPath: null,
    handoff: { intent: "ask", gate: "none", package: { body: approvalDetails(call), refs: { results: [], items: [], notes: [] } } },
    actionApproval: mark,
  };
}
