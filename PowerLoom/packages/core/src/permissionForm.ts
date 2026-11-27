import type { AnswerForm } from "./models/AnswerForm";
import { choiceField } from "./answerForms/decisionForm";

// The answer of a question that asks a person's permission (WorkerApprovalMark, ActionApprovalMark), read from
// `data.answer.values`, never from the answer's text.
export const PERMISSION_FIELD = "decision";
export const PERMISSION_APPROVE_OPTION = "Approve";
export const PERMISSION_REJECT_OPTION = "Reject";

/** Two buttons: a click answers. A buttons field has no default, so only a person's click answers it. */
export function permissionForm(): AnswerForm {
  const field = choiceField(PERMISSION_FIELD, "Decision", [PERMISSION_APPROVE_OPTION, PERMISSION_REJECT_OPTION]);

  return { fields: [{ ...field, kind: "buttons" }] };
}
