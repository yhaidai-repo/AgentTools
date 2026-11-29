import { ITEM_TEXT_LIMITS, PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION, permissionForm } from "@powerloom/core";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { HandoffDraft } from "../taskCreation/models/HandoffDraft";
import { USER } from "../taskCreation/taskTargets";
import type { WorkerApprovalQuestion } from "./models/WorkerApprovalQuestion";

const TITLE_MAX = 120;

/** The question a person answers before the entry of an Ask flow may call a worker: two buttons, no recommendation and no default, so
 *  only a person answers it. What would be sent is in its package, which the item page shows as Context. */
export function workerApprovalTask(question: WorkerApprovalQuestion): CreatedTask {
  const worker = `${question.workerLabel} (${question.mark.workerId})`;

  return {
    assignee: USER, kind: "question",
    title: `Approve ${question.workerLabel} for ${question.taskId}`.slice(0, TITLE_MAX),
    goal: `May ${question.askerLabel} send work to ${worker} in this flow run?`.slice(0, ITEM_TEXT_LIMITS.question),
    doneWhen: "Approve or Reject is chosen", outOfScope: null, effort: "lookup",
    reason: `This flow asks you first. It wants to send: ${oneLineOf(question.message)}`.slice(0, ITEM_TEXT_LIMITS.why),
    evidence: [], blocking: true, dependsOn: [], options: [PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION], recommended: null,
    steps: [], form: permissionForm(), docPath: null,
    handoff: handoffOf(question, worker),
    workerApproval: question.mark,
  };
}

// An ask hand-off: the task waits for the answer, and its next run reads it. Gate none: a dismissal releases the task too.
function handoffOf(question: WorkerApprovalQuestion, worker: string): HandoffDraft {
  const body = [
    `## What ${question.askerLabel} wants to send to ${worker}`,
    question.message,
    "Approve lets this task call that agent as often as the work needs within its run limits and budgets, for this flow run. Reject refuses it for this flow run.",
  ].join("\n\n");

  return { intent: "ask", gate: "none", package: { body, refs: { results: [], items: [], notes: [] } } };
}

function oneLineOf(message: string): string {
  return message.replace(/\s+/g, " ").trim();
}
