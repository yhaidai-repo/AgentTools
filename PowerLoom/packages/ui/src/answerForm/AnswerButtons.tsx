import type { FormField } from "@powerloom/core/src/models/FormField";

// The buttons field: one button per option, each submitting the form with that option as the answer.
export function AnswerButtons({ field, disabled }: { field: FormField; disabled: boolean }) {
  return (
    <span className="answer-buttons" role="group" aria-label={field.label}>
      <span className="muted">{field.label}</span>
      {field.options.map((option) => <button key={option} type="submit" name={`answer:${field.id}`} value={option} disabled={disabled}>{option}</button>)}
    </span>
  );
}
