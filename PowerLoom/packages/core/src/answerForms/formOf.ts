import type { AnswerForm } from "../models/AnswerForm";
import type { AnswerValue } from "../models/AnswerValue";
import type { FormAnswer } from "../models/FormAnswer";
import { FORM_LIMITS } from "./formLimits";
import { validateForm } from "./validateForm";

type Data = Record<string, unknown>;

const STEP_FIELD_PREFIX = "step";

// The form an item carries in its `data`: `data.form` for the items agents create with one, and for a human task from before
// forms (`data.steps`, each answered with text) one text field per step, `step1`, `step2`… (PowerLoom's AnswerForms.Read).
export function formOf(data: unknown): AnswerForm | null {
  if (!isData(data)) {
    return null;
  }

  if (data.form !== undefined && data.form !== null) {
    const form = validateForm(data.form);

    return form.ok ? form.value : null;
  }

  return Array.isArray(data.steps) ? { fields: uniqueLabels(data.steps.map(stepField)) } : null;
}

// Two steps can start with the same words (or the same 120 characters): the later ones get " (2)", " (3)", so no answer hides another.
function uniqueLabels(fields: AnswerForm["fields"]): AnswerForm["fields"] {
  const seen = new Map<string, number>();

  return fields.map((field) => {
    const key = field.label.toLowerCase();
    const occurrence = (seen.get(key) ?? 0) + 1;
    const suffix = ` (${occurrence})`;

    seen.set(key, occurrence);

    return occurrence === 1 ? field : { ...field, label: `${field.label.slice(0, FORM_LIMITS.label - suffix.length)}${suffix}` };
  });
}

export function stepFieldId(index: number): string {
  return `${STEP_FIELD_PREFIX}${index + 1}`;
}

// The stored answer (`data.answer`): {fieldId: value}, the comment, who and when.
export function answerOf(data: unknown): FormAnswer | null {
  const stored = isData(data) && isData(data.answer) ? data.answer : null;

  if (!stored || !isData(stored.values)) {
    return null;
  }

  return {
    values: stored.values as Record<string, AnswerValue>,
    comment: typeof stored.comment === "string" ? stored.comment : null,
    by: typeof stored.by === "string" ? stored.by : "",
    at: typeof stored.at === "string" ? stored.at : "",
  };
}

function stepField(step: unknown, index: number): AnswerForm["fields"][number] {
  const action = isData(step) && typeof step.action === "string" ? step.action.trim() : "";

  return { id: stepFieldId(index), label: action ? action.slice(0, FORM_LIMITS.label) : `Step ${index + 1}`, kind: "text", options: [], required: false, default: null };
}

function isData(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
