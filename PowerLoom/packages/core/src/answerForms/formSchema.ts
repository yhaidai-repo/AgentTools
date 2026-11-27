import { z } from "zod";
import { FIELD_KINDS } from "../models/FieldKind";
import { FORM_LIMITS } from "./formLimits";

export const FORM_HELP = [
  "An answer form: preset controls the person fills in instead of free text. Use it when the answer is a decision or a short set of facts you can list (approve or reject, which of A / B / C, confirm, a number); leave it out when the answer is free text.",
  "Kinds: select (one of `options`), multiselect (several of `options`), switch (on / off), checkbox (a required one must be ticked), buttons (2 to 6 `options`; a click submits the form, so a form has at most one buttons field and no separate submit), text, number.",
  "select, multiselect and buttons need 2 or more `options`; the other kinds take none. `default` is used when the field is left out. Every form also keeps an optional comment.",
  "The person's answers come back to you as `label → value` lines (with the comment) under the item in <existing-items> and in ref_read; the form's `label` is what you will read, so make it short and clear.",
].join(" ");

const fieldInput = z.object({
  id: z.string().min(1).max(40).describe("Short key of the field: letters, digits, - and _, starting with a letter"),
  label: z.string().min(1).max(FORM_LIMITS.label).describe("What the person sees, and what you read back"),
  kind: z.enum(FIELD_KINDS),
  options: z.array(z.string().min(1).max(FORM_LIMITS.option)).max(FORM_LIMITS.options).default([]).describe("The choices of select, multiselect and buttons"),
  required: z.boolean().default(false),
  default: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).nullable().default(null).describe("The value when the field is left out: an option, a list of options, true / false, a number or a text"),
});

// The `form` input of the tools that create a human task, a question or a finding. The tool still runs validateForm on it, for
// what spans fields and for the defaults.
export const answerFormInput = z.object({
  fields: z.array(fieldInput).min(1).max(FORM_LIMITS.fields),
});

// The tools take the form as an option: none leaves the answer free text.
export const optionalAnswerForm = answerFormInput.nullable().default(null).describe(FORM_HELP);

export type AnswerFormInput = z.infer<typeof answerFormInput>;
