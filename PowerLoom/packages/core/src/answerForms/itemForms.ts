import { answerLines, displayValue, formLines } from "./answerLines";
import { answerOf, formOf } from "./formOf";

// What an item's answer form and answers look like to a reader that works from the row: `read_ref`, the PBI context.

/** The answers as `label → value` lines (and the comment), or null when the item has no form or no stored answer. */
export function answerTextOf(data: unknown): string | null {
  const form = formOf(data);
  const answer = answerOf(data);

  if (!form || !answer) {
    return null;
  }

  const lines = answerLines(form, answer);

  return lines.length > 0 ? lines.join("\n") : null;
}

/** The fields of an item's form as lines, or null when it has none. */
export function formTextOf(data: unknown): string | null {
  const form = formOf(data);

  return form ? formLines(form).join("\n") : null;
}

/** The same answers as {label: value} for a JSON view, with the comment, who and when. */
export function answersViewOf(data: unknown): { answers: Record<string, string>; comment: string | null; by: string; at: string } | null {
  const form = formOf(data);
  const answer = answerOf(data);

  if (!form || !answer) {
    return null;
  }

  const answers = Object.fromEntries(form.fields.filter((field) => field.id in answer.values).map((field) => [field.label, displayValue(field, answer.values[field.id])]));

  return { answers, comment: answer.comment, by: answer.by, at: answer.at };
}
