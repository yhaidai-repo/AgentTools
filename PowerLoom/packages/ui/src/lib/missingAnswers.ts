import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import type { FormField } from "@powerloom/core/src/models/FormField";

// The required fields of an answer form that the form data leaves empty, each with what to tell: the API refuses them too
// (its answer check), this points at the field before sending. A required checkbox is a confirmation, so it must be ticked; a
// switch is always answered; the buttons field is answered by the click.
export function missingAnswers(form: AnswerForm, data: FormData): Record<string, string> {
  const empty = form.fields.filter((field) => field.required && isEmpty(field, data));

  return Object.fromEntries(empty.map((field) => [field.id, problemOf(field)]));
}

function isEmpty(field: FormField, data: FormData): boolean {
  const name = `answer:${field.id}`;

  switch (field.kind) {
    case "checkbox":
      return !data.has(name);
    case "multiselect":
      return data.getAll(name).length === 0;
    case "select":
    case "text":
    case "number":
      return String(data.get(name) ?? "").trim() === "";
    default:
      return false;
  }
}

function problemOf(field: FormField): string {
  if (field.kind === "checkbox") {
    return "Tick this to continue.";
  }

  return field.kind === "multiselect" ? "Choose at least one." : "Fill this in.";
}
