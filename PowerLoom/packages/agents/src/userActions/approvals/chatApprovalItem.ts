import { HANDOFF_CONTEXT_KEY, PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION, permissionForm, type ActionApprovalMark } from "@powerloom/core";
import { USER_ASSIGNEE, type ItemSpecInput } from "../../taskCreation/commitCreatedTasks";
import type { ApprovalCall } from "../models/ApprovalCall";
import { approvalDetails, approvalGoal, approvalReason, approvalTitle } from "./approvalTexts";

/** The question a chat's call waits on: an open item of the vault, without a task or a PBI, that names the chat session. */
export function chatApprovalItem(call: ApprovalCall, mark: ActionApprovalMark): ItemSpecInput {
  const askedBy = `Asked by ${mark.requester} in the chat session ${mark.chatSessionId}.`;
  const data = {
    why: approvalReason(call.action),
    options: [PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION],
    form: permissionForm(),
    [HANDOFF_CONTEXT_KEY]: `${approvalDetails(call)}\n\n${askedBy}`,
    actionApproval: mark,
    blocking: false,
  };

  return {
    prefix: "Q", pbiId: null, kind: "question", vault: mark.vault, parentId: null, title: approvalTitle(call), status: "open", assignee: USER_ASSIGNEE,
    body: approvalGoal(`the chat ${mark.requester}`, call, `of vault ${mark.vault}`), data, output: false, createdByRun: false,
  };
}
