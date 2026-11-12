import type { FormField } from "@powerloom/core/src/models/FormField";

// The plain control of one answer-form field (stage 3's fallback; stage 4 replaces it with the shared form component). Its
// name is `answer:<fieldId>`, the page's form action reads the answers from there. A buttons field is not drawn here: its
// buttons submit the form (AnswerButtons).
export function FormFieldControl({ field }: { field: FormField }) {
  const name = `answer:${field.id}`;

  switch (field.kind) {
    case "select":
      return <SelectControl field={field} name={name} />;
    case "multiselect":
      return <MultiselectControl field={field} name={name} />;
    case "switch":
    case "checkbox":
      return <FlagControl field={field} name={name} />;
    case "number":
      return <label className="form-field">{field.label}<input type="number" step="any" name={name} required={field.required} defaultValue={typeof field.default === "number" ? field.default : undefined} /></label>;
    default:
      return <label className="form-field">{field.label}<textarea name={name} rows={3} required={field.required} defaultValue={typeof field.default === "string" ? field.default : undefined} /></label>;
  }
}

function SelectControl({ field, name }: { field: FormField; name: string }) {
  return (
    <label className="form-field">
      {field.label}
      <select name={name} required={field.required} defaultValue={typeof field.default === "string" ? field.default : ""}>
        <option value="">–</option>
        {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

function MultiselectControl({ field, name }: { field: FormField; name: string }) {
  const chosen = Array.isArray(field.default) ? field.default : [];

  return (
    <fieldset className="form-field">
      <legend>{field.label}</legend>
      {field.options.map((option) => <label key={option}><input type="checkbox" name={name} value={option} defaultChecked={chosen.includes(option)} /> {option}</label>)}
    </fieldset>
  );
}

function FlagControl({ field, name }: { field: FormField; name: string }) {
  return (
    <label className="form-field">
      <input type="checkbox" name={name} role={field.kind === "switch" ? "switch" : undefined} required={field.required && field.kind === "checkbox"} defaultChecked={field.default === true} /> {field.label}
    </label>
  );
}

// The buttons field: one button per option, each submitting the form with that option as the answer.
export function AnswerButtons({ field, disabled }: { field: FormField; disabled: boolean }) {
  return (
    <div className="actions" role="group" aria-label={field.label}>
      <span className="muted">{field.label}</span>
      {field.options.map((option) => <button key={option} type="submit" name={`answer:${field.id}`} value={option} disabled={disabled}>{option}</button>)}
    </div>
  );
}
