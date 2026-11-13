import type { AnswerValue } from "./AnswerValue";

// A person's answer to a form as stored in `local_item.data.answer`: {fieldId: value} for the fields that have a value, the
// form's optional comment, who answered and when.
export interface FormAnswer {
  values: Record<string, AnswerValue>;
  comment: string | null;
  by: string;
  at: string;
}
