import type { AnswerForm } from "./models/AnswerForm";
import { choiceField } from "./answerForms/decisionForm";

// The answer of a worker approval question (WorkerApprovalMark), read from `data.answer.values`, never from the answer's text.
export const WORKER_APPROVAL_FIELD = "decision";
export const WORKER_APPROVE_OPTION = "Approve";
export const WORKER_REJECT_OPTION = "Reject";

/** Two buttons: a click answers. A buttons field has no default, so only a person's click answers it. */
export function workerApprovalForm(): AnswerForm {
  const field = choiceField(WORKER_APPROVAL_FIELD, "Decision", [WORKER_APPROVE_OPTION, WORKER_REJECT_OPTION]);

  return { fields: [{ ...field, kind: "buttons" }] };
}
