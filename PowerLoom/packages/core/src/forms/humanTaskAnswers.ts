import type { localItem } from "@powerloom/db";
import { formOf } from "../answerForms/formOf";
import type { AnswerValue } from "../models/AnswerValue";
import type { CloseDecision } from "../models/CloseItemRequest";
import type { FormField } from "../models/FormField";
import { formText } from "./formFields";

export const ANSWER_FIELD_PREFIX = "answer:";

// The answers of an item's form from the page's form data (fields `answer:<fieldId>`), {fieldId: value} for the fields the
// person filled in; an item without a form has none. A switch or checkbox is answered by being there or not, a number that is
// not one is sent as typed, so the API names the field.
export function answersFromForm(item: typeof localItem.$inferSelect, form: FormData): Record<string, AnswerValue> {
  const fields = formOf(item.data)?.fields ?? [];
  const entries = fields.map((field) => [field.id, valueOf(field, form)] as const);

  return Object.fromEntries(entries.filter((entry): entry is readonly [string, AnswerValue] => entry[1] !== null));
}

// What goes to the API for a decision: answers come with an answer or done. A dismissal or a cancellation carries none, so the
// switches and defaults a form always fills in never block it.
export function answersForDecision(item: typeof localItem.$inferSelect, form: FormData, decision: CloseDecision): Record<string, AnswerValue> {
  return decision === "answer" || decision === "done" ? answersFromForm(item, form) : {};
}

function valueOf(field: FormField, form: FormData): AnswerValue | null {
  const name = `${ANSWER_FIELD_PREFIX}${field.id}`;

  switch (field.kind) {
    case "multiselect": {
      const chosen = form.getAll(name).map(String);

      return chosen.length > 0 ? chosen : null;
    }
    case "switch":
    case "checkbox":
      return form.has(name);
    case "number": {
      const text = formText(form, name);

      return text === null ? null : numberOrText(text);
    }
    default:
      return formText(form, name);
  }
}

function numberOrText(text: string): AnswerValue {
  const number = Number(text);

  return Number.isFinite(number) ? number : text;
}
