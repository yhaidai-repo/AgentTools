import type { AnswerForm } from "@powerloom/core";

// The question for a hot-fix's base (KI-024). PowerLoom reads its `baseBranch` answer as the branch the work branch starts from (WorkBases
// in PowerLoom.Domain, which names the same field), and only a person answers it: a guessed release is never a base, so it has no defaults.
export const BASE_BRANCH_FIELD = "baseBranch";

export const BASE_QUESTION_FORM: AnswerForm = {
  fields: [
    { id: BASE_BRANCH_FIELD, label: "Branch this hot-fix is built from", kind: "text", options: [], required: true, default: null },
    { id: "scriptFolder", label: "DB script folder of that release", kind: "text", options: [], required: true, default: null },
  ],
};

export function asksBaseBranch(question: { form?: AnswerForm | null }): boolean {
  return question.form?.fields.some((field) => field.id === BASE_BRANCH_FIELD) ?? false;
}
