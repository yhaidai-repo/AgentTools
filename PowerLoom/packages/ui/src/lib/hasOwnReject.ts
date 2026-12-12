import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";

/** Whether the form's own buttons already offer Reject (a fact proposal's): the generic Reject would be a second "no". */
export function hasOwnReject(form: AnswerForm | null | undefined): boolean {
  return form?.fields.some((field) => field.kind === "buttons" && field.options.some((option) => option.toLowerCase() === "reject")) ?? false;
}
