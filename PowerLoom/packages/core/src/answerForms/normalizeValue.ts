import type { AnswerValue } from "../models/AnswerValue";
import type { FormField } from "../models/FormField";
import type { Outcome } from "../models/Outcome";
import { FORM_LIMITS } from "./formLimits";

// A value for a field, checked against its kind and returned in the shape it is stored in (PowerLoom's FieldValues): select
// and buttons a string from the options, multiselect a list of them, switch and checkbox a flag, text a string, number a number.
export function normalizeValue(field: FormField, value: unknown): Outcome<AnswerValue> {
  switch (field.kind) {
    case "select":
    case "buttons":
      return choice(field, value);
    case "multiselect":
      return choices(field, value);
    case "switch":
    case "checkbox":
      return typeof value === "boolean" ? { ok: true, value } : wrong(field, "needs true or false");
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? { ok: true, value } : wrong(field, "needs a number");
    default:
      return text(field, value);
  }
}

function choice(field: FormField, value: unknown): Outcome<AnswerValue> {
  if (typeof value !== "string") {
    return wrong(field, "needs one of the options");
  }

  return field.options.includes(value) ? { ok: true, value } : wrong(field, `has no option "${value}"; use ${field.options.join(" / ")}`);
}

function choices(field: FormField, value: unknown): Outcome<AnswerValue> {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    return wrong(field, "needs a list of options");
  }

  const unknown = (value as string[]).find((item) => !field.options.includes(item));

  if (unknown !== undefined) {
    return wrong(field, `has no option "${unknown}"; use ${field.options.join(" / ")}`);
  }

  return { ok: true, value: field.options.filter((option) => (value as string[]).includes(option)) };
}

function text(field: FormField, value: unknown): Outcome<AnswerValue> {
  if (typeof value !== "string") {
    return wrong(field, "needs a text");
  }

  return value.length <= FORM_LIMITS.text ? { ok: true, value: value.trim() } : wrong(field, `is longer than ${FORM_LIMITS.text} characters`);
}

function wrong(field: FormField, reason: string): Outcome<never> {
  return { ok: false, error: `"${field.label}" ${reason}.` };
}
