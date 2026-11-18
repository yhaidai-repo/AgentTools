import type { AnswerForm } from "../models/AnswerForm";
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
