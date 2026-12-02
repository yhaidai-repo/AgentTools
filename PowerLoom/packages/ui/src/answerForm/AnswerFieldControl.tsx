import type { FormField } from "@powerloom/core/src/models/FormField";
import { Field } from "../components/Field";
import { SwitchField } from "../components/SwitchField";
import { AnswerChips } from "./AnswerChips";
import { hintOf } from "./hintOf";
import { optionText } from "./optionText";
import { textRowsOf } from "./textRowsOf";

// The control of one field in the design system's own parts: a select in a labelled field, toggle chips for several
// choices, a switch or a checkbox, a line of text or a number. Its name is `answer:<fieldId>`; a `required` field says so
// next to its label, and a field the form could not send says why (`problem`, marked invalid for assistive technology).
export function AnswerFieldControl({ field, problem, recommended = null }: { field: FormField; problem?: string; recommended?: string | null }) {
  const name = `answer:${field.id}`;
  const invalid = problem ? true : undefined;

  switch (field.kind) {
    case "select":
      return <SelectControl field={field} name={name} problem={problem} recommended={recommended} />;
    case "multiselect":
      return <AnswerChips field={field} name={name} problem={problem} />;
    case "switch":
      return <SwitchField name={name} label={field.label} hint={hintOf(field)} defaultChecked={field.default === true} />;
    case "checkbox":
      return <CheckControl field={field} name={name} problem={problem} />;
    case "number":
      return <Field label={field.label} hint={hintOf(field)} problem={problem}><input type="number" step="any" name={name} required={field.required} aria-invalid={invalid} defaultValue={typeof field.default === "number" ? field.default : undefined} /></Field>;
    default:
      return <Field label={field.label} hint={hintOf(field)} problem={problem}><textarea name={name} rows={textRowsOf(field.default)} required={field.required} aria-invalid={invalid} defaultValue={typeof field.default === "string" ? field.default : undefined} /></Field>;
  }
}

function SelectControl({ field, name, problem, recommended }: { field: FormField; name: string; problem?: string; recommended: string | null }) {
  return (
    <Field label={field.label} hint={hintOf(field)} problem={problem}>
      <select name={name} required={field.required} aria-invalid={problem ? true : undefined} defaultValue={typeof field.default === "string" ? field.default : ""}>
        <option value="">–</option>
        {field.options.map((option) => <option key={option} value={option}>{optionText(option, recommended)}</option>)}
      </select>
    </Field>
  );
}

function CheckControl({ field, name, problem }: { field: FormField; name: string; problem?: string }) {
  const hint = hintOf(field);

  return (
    <>
      <label className="check-field">
        <input type="checkbox" name={name} required={field.required} aria-invalid={problem ? true : undefined} defaultChecked={field.default === true} />
        <span>{field.label}{hint && <small>{hint}</small>}</span>
      </label>
      {problem && <span className="field-problem">{problem}</span>}
    </>
  );
}
