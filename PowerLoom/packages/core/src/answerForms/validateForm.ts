import type { AnswerForm } from "../models/AnswerForm";
import { FIELD_KINDS, type FieldKind } from "../models/FieldKind";
import type { FormField } from "../models/FormField";
import type { Outcome } from "../models/Outcome";
import { FORM_LIMITS, isChoiceKind } from "./formLimits";
import { normalizeValue } from "./normalizeValue";

type Raw = Record<string, unknown>;

// Checks a form an agent declares, the way PowerLoom's API checks it when the item is answered (AnswerForms.Parse); the
// create tools run it first, so an agent is told at once what to fix. The form that comes back is the normalized one.
export function validateForm(raw: unknown): Outcome<AnswerForm> {
  const list = isRecord(raw) && Array.isArray(raw.fields) ? raw.fields : null;

  if (!list) {
    return invalid("A form is an object with a list of `fields`.");
  }

  const checked = list.map(validateField);
  const failed = checked.find((field) => !field.ok);

  if (failed && !failed.ok) {
    return failed;
  }

  const fields = checked.flatMap((field) => (field.ok ? [field.value] : []));
  const problem = problemAcrossFields(fields);

  return problem ? invalid(problem) : { ok: true, value: { fields } };
}

function validateField(entry: unknown, position: number): Outcome<FormField> {
  if (!isRecord(entry)) {
    return fieldProblem(position, "is not an object");
  }

  const options = optionsOf(entry);
  const required = entry.required === undefined || entry.required === null ? false : entry.required;
  const problem = problemOfField(entry, options, required);

  if (problem) {
    return fieldProblem(position, problem);
  }

  const field: FormField = {
    id: entry.id as string,
    label: (entry.label as string).trim(),
    kind: entry.kind as FieldKind,
    options: options!,
    required: (required as boolean) || entry.kind === "buttons",
    default: null,
  };

  return defaultOf(entry, field, position);
}

function problemOfField(entry: Raw, options: string[] | null, required: unknown): string | null {
  if (typeof entry.id !== "string" || !FORM_LIMITS.id.test(entry.id)) {
    return "needs an `id` of letters, digits, `-` and `_`, starting with a letter (at most 40)";
  }

  if (typeof entry.label !== "string" || entry.label.trim().length === 0 || entry.label.trim().length > FORM_LIMITS.label) {
    return `needs a \`label\` of 1 to ${FORM_LIMITS.label} characters`;
  }

  if (!FIELD_KINDS.includes(entry.kind as FieldKind)) {
    return `has the kind \`${String(entry.kind)}\`; use ${FIELD_KINDS.join(", ")}`;
  }

  if (typeof required !== "boolean") {
    return "has a `required` that is not true or false";
  }

  return problemOfOptions(entry.kind as FieldKind, options);
}

function problemOfOptions(kind: FieldKind, options: string[] | null): string | null {
  if (options === null) {
    return "has `options` that are not a list of texts";
  }

  if (!isChoiceKind(kind)) {
    return options.length === 0 ? null : `is a ${kind}: it takes no \`options\``;
  }

  const max = kind === "buttons" ? FORM_LIMITS.buttons : FORM_LIMITS.options;

  if (options.length < FORM_LIMITS.minOptions || options.length > max) {
    return `is a ${kind}: give ${FORM_LIMITS.minOptions} to ${max} \`options\``;
  }

  if (options.some((option) => option.length === 0 || option.length > FORM_LIMITS.option) || new Set(options).size !== options.length) {
    return `has \`options\` that are empty, longer than ${FORM_LIMITS.option} characters or repeated`;
  }

  return null;
}

function defaultOf(entry: Raw, field: FormField, position: number): Outcome<FormField> {
  if (entry.default === undefined || entry.default === null) {
    return { ok: true, value: field };
  }

  if (field.kind === "buttons") {
    return fieldProblem(position, "is a buttons field: a click is its answer, so it has no `default`");
  }

  const value = normalizeValue(field, entry.default);

  return value.ok ? { ok: true, value: { ...field, default: value.value } } : fieldProblem(position, "has a `default` that does not fit its kind");
}

function problemAcrossFields(fields: FormField[]): string | null {
  if (fields.length === 0 || fields.length > FORM_LIMITS.fields) {
    return `A form has 1 to ${FORM_LIMITS.fields} fields.`;
  }

  if (new Set(fields.map((field) => field.id)).size !== fields.length) {
    return "The ids of a form's fields must be different.";
  }

  // Answers are read back by label, so two fields with one label would be one answer to a reader.
  if (new Set(fields.map((field) => field.label.toLowerCase())).size !== fields.length) {
    return "The labels of a form's fields must be different.";
  }

  return fields.filter((field) => field.kind === "buttons").length > 1 ? "A form has at most one buttons field: it submits the form." : null;
}

function optionsOf(entry: Raw): string[] | null {
  if (entry.options === undefined || entry.options === null) {
    return [];
  }

  if (!Array.isArray(entry.options) || entry.options.some((option) => typeof option !== "string")) {
    return null;
  }

  return (entry.options as string[]).map((option) => option.trim());
}

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldProblem(position: number, reason: string): Outcome<never> {
  return invalid(`Form field ${position + 1} ${reason}.`);
}

function invalid(error: string): Outcome<never> {
  return { ok: false, error };
}
