import type { FormField } from "@powerloom/core/src/models/FormField";
import { hintOf } from "./hintOf";

// A multiselect as the toggle chips the repositories use: each option is a checkbox that lights up when chosen.
export function AnswerChips({ field, name, problem }: { field: FormField; name: string; problem?: string }) {
  const chosen = Array.isArray(field.default) ? field.default : [];
  const hint = hintOf(field);

  return (
    <fieldset className="answer-chips">
      <legend className="field-label">{field.label}{hint && <small>{hint}</small>}</legend>
      <div className="repo-chips">
        {field.options.map((option) => (
          <label key={option} className="repo-check">
            <input type="checkbox" name={name} value={option} aria-invalid={problem ? true : undefined} defaultChecked={chosen.includes(option)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
      {problem && <span className="field-problem">{problem}</span>}
    </fieldset>
  );
}
