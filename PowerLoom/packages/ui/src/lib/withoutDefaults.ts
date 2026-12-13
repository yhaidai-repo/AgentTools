import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";

// A choice only the user makes starts empty: a default an agent stored would record as the user's own decision (KI-064).
export function withoutDefaults(form: AnswerForm): AnswerForm {
  return { fields: form.fields.map((field) => ({ ...field, default: null })) };
}
