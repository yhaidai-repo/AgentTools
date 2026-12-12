import type { AnswerForm } from "../models/AnswerForm";
import type { AnswerValue } from "../models/AnswerValue";
import type { FormAnswer } from "../models/FormAnswer";
import type { FormField } from "../models/FormField";
import { OTHER_ANSWER_TEXT, isOtherAnswer } from "../forms/otherAnswer";

export const COMMENT_LABEL = "Comment";

// The answers of a form as `label → value` lines, then the comment: what the next run reads in the PBI context and in
// `ref_read` (PowerLoom's FormAnswerText.Lines writes the same for the note).
export function answerLines(form: AnswerForm, answer: FormAnswer): string[] {
  const lines = form.fields.filter((field) => field.id in answer.values).map((field) => line(field.label, displayValue(field, answer.values[field.id])));

  return answer.comment ? [...lines, line(COMMENT_LABEL, answer.comment)] : lines;
}

// A value of several lines (pasted results) continues under its label, indented so the list stays one list.
export function line(label: string, value: string): string {
  return `- ${label} → ${value.trim().replace(/\r\n/g, "\n").replace(/\n/g, "\n  ")}`;
}

// The value as the person's words, not JSON.
export function displayValue(field: FormField, value: AnswerValue): string {
  if (isOtherAnswer(field, value)) {
    return OTHER_ANSWER_TEXT;
  }

  if (Array.isArray(value)) {
    return value.join(", ");
  }

  if (typeof value === "boolean") {
    return value ? "yes" : "no";
  }

  return String(value);
}

// The fields of a form as lines, so an open item says what it asks for: `- label (kind: a / b), required`.
export function formLines(form: AnswerForm): string[] {
  return form.fields.map((field) => `- ${field.label} (${field.kind}${field.options.length > 0 ? `: ${field.options.join(" / ")}` : ""})${field.required ? ", required" : ""}`);
}
