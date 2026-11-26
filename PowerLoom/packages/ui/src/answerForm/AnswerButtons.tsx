import type { FormField } from "@powerloom/core/src/models/FormField";
import { optionText } from "./optionText";

// The buttons field: one button per option, each submitting the form with that option as the answer.
export function AnswerButtons({ field, disabled, recommended = null }: { field: FormField; disabled: boolean; recommended?: string | null }) {
  return (
    <span className="answer-buttons" role="group" aria-label={field.label}>
      <span className="muted">{field.label}</span>
      {field.options.map((option) => <button key={option} type="submit" name={`answer:${field.id}`} value={option} disabled={disabled}>{optionText(option, recommended)}</button>)}
    </span>
  );
}
