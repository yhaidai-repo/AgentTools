import type { AnswerForm } from "../models/AnswerForm";
import type { FieldKind } from "../models/FieldKind";
import type { FormField } from "../models/FormField";
import { FORM_LIMITS } from "./formLimits";

/** One choice among preset options: a required select with no default, so the person decides. */
export function choiceField(id: string, label: string, options: string[]): FormField {
  return { id, label: label.slice(0, FORM_LIMITS.label), kind: "select", options, required: true, default: null };
}

/** An optional free-text box, for what a choice needs said (the changes, the corrections, why not). */
export function noteField(id: string, label: string): FormField {
  return { id, label: label.slice(0, FORM_LIMITS.label), kind: "text", options: [], required: false, default: null };
}

/** A decision as a form (KI-018): the preset choice and, optionally, a box for what the choice needs said. */
export function decisionForm(label: string, options: string[], noteLabel: string | null): AnswerForm {
  const fields = [choiceField("decision", label, options), ...(noteLabel ? [noteField("note", noteLabel)] : [])];

  return { fields };
}

/** The form a question is answered with (KI-027, the rule of KI-018): its own, or else its options as controls. Unusable options
 *  (empty, too long, repeated) are left out rather than refused; null when fewer than two remain or too many for a select. */
export function questionFormOf(form: AnswerForm | null, options: string[]): AnswerForm | null {
  if (form) {
    return form;
  }

  const usable = usableOptions(options);
  const fits = usable.length >= FORM_LIMITS.minOptions && usable.length <= FORM_LIMITS.options;

  return fits ? optionsForm(usable) : null;
}

/** Options as one required control: buttons while they fit (a click answers), a select beyond that. The page marks the question's
 *  recommended option on it; the form's own comment holds what an option needs said, such as the changes. */
export function optionsForm(options: string[]): AnswerForm {
  const kind: FieldKind = options.length <= FORM_LIMITS.buttons ? "buttons" : "select";

  return { fields: [{ id: "answer", label: "Your answer", kind, options, required: true, default: null }] };
}

function usableOptions(options: string[]): string[] {
  const trimmed = options.map((option) => option.trim()).filter((option) => option.length > 0 && option.length <= FORM_LIMITS.option);

  return [...new Set(trimmed)];
}
