import { displayValue, type AnswerForm, type AnswerValue, type FormField } from "@powerloom/core";
import type { AutoAnswerable } from "./models/AutoAnswerable";
import type { SuggestedDefault } from "./models/SuggestedDefault";

/** What a question suggests to go on with: its recommended option or, with a form, the answers its defaults and the recommendation
 *  give; null when it suggests nothing. */
export function suggestedDefaultOf(question: AutoAnswerable): SuggestedDefault | null {
  return question.form ? formDefaultOf(question.form, question) : optionDefaultOf(question);
}

function optionDefaultOf(question: AutoAnswerable): SuggestedDefault | null {
  const option = matchingOption(question.options, question.recommended);

  return option === null ? null : { summary: option, values: {} };
}

// A form with a required field nothing fills suggests nothing; one without any value falls back to the recommended option.
function formDefaultOf(form: AnswerForm, question: AutoAnswerable): SuggestedDefault | null {
  const values = defaultValuesOf(form, question.recommended);

  if (!form.fields.every((field) => !field.required || isAnswered(field, values[field.id]))) {
    return null;
  }

  return Object.keys(values).length > 0 ? { summary: summaryOf(form, values), values } : optionDefaultOf(question);
}

// The recommendation comes last, so it replaces the default of the field it fills.
function defaultValuesOf(form: AnswerForm, recommended: AutoAnswerable["recommended"]): Record<string, AnswerValue> {
  const defaults = form.fields.map((field): [string, AnswerValue | null] => [field.id, field.default]);
  const entries = [...defaults, ...recommendedEntries(form, recommended)];

  return Object.fromEntries(entries.filter((entry): entry is [string, AnswerValue] => isFilled(entry[1])));
}

// The recommendation fills a choice field only when no other field offers it too: which one it meant would be a guess.
function recommendedEntries(form: AnswerForm, recommended: AutoAnswerable["recommended"]): [string, AnswerValue][] {
  const offering = form.fields.flatMap((field): [string, AnswerValue][] => {
    const option = matchingOption(field.options, recommended);

    return option === null ? [] : [[field.id, field.kind === "multiselect" ? [option] : option]];
  });

  return offering.length === 1 ? offering : [];
}

// Compared ignoring case and surrounding whitespace.
function matchingOption(options: readonly string[], recommended: AutoAnswerable["recommended"]): string | null {
  const wanted = recommended?.trim().toLowerCase();

  return options.find((option) => option.trim().toLowerCase() === wanted) ?? null;
}

function isFilled(value: AnswerValue | null): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  return value !== null && String(value).trim() !== "";
}

// A required checkbox is a confirmation, so only a ticked one answers it (as PowerLoom checks a person's answer).
function isAnswered(field: FormField, value: AnswerValue | undefined): boolean {
  return field.kind === "checkbox" ? value === true : value !== undefined;
}

// A one-field form's answer is its value alone, as an option would be (the options a question's form is made of, KI-027).
function summaryOf(form: AnswerForm, values: Record<string, AnswerValue>): string {
  if (form.fields.length === 1) {
    return displayValue(form.fields[0], values[form.fields[0].id]);
  }

  return form.fields.filter((field) => field.id in values).map((field) => `${field.label} → ${displayValue(field, values[field.id])}`).join("; ");
}
