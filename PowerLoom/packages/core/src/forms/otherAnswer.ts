import type { FormField } from "../models/FormField";

/** The value of a buttons field the person answered with their own words: the comment is the answer (PowerLoom's FormAnswers.Other). */
export const OTHER_ANSWER = "Other";

export const OTHER_ANSWER_TEXT = "Other (own answer, in the comment)";

/** An option of the field that is itself called Other is a plain option, not the person's own answer. */
export function isOtherAnswer(field: FormField, value: unknown): boolean {
  return field.kind === "buttons" && value === OTHER_ANSWER && !field.options.includes(OTHER_ANSWER);
}
