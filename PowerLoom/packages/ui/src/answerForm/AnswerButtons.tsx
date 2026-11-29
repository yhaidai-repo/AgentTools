import type { FormField } from "@powerloom/core/src/models/FormField";
import { isRecommendedOption } from "./optionText";

interface AnswerButtonsProps {
  field: FormField;
  disabled: boolean;
  recommended?: string | null;
}

// The buttons field: one button per option, each submitting the form with that option as the answer. The recommended
// option is the one filled button and the others are outlined (user, 2026-11-29: a row of filled buttons gave no lead);
// a screen reader and the hover still say "recommended" (KI-027).
export function AnswerButtons({ field, disabled, recommended = null }: AnswerButtonsProps) {
  return (
    <span className="answer-buttons" role="group" aria-label={field.label}>
      <span className="muted">{field.label}</span>
      {field.options.map((option) => <AnswerButton key={option} fieldId={field.id} option={option} isRecommended={isRecommendedOption(option, recommended)} disabled={disabled} />)}
    </span>
  );
}

function AnswerButton({ fieldId, option, isRecommended, disabled }: { fieldId: string; option: string; isRecommended: boolean; disabled: boolean }) {
  if (isRecommended) {
    return <button type="submit" name={`answer:${fieldId}`} value={option} disabled={disabled} title="Recommended" aria-label={`${option} (recommended)`}>{option}</button>;
  }

  return <button type="submit" name={`answer:${fieldId}`} value={option} disabled={disabled} className="secondary">{option}</button>;
}
