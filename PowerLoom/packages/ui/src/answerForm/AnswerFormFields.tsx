import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import { AnswerFieldControl } from "./AnswerFieldControl";

// The controls of an answer form an agent declared (select, multiselect, switch, checkbox, text, number) and its optional
// comment, shared by Flow's and Management's item pages. Each control posts as `answer:<fieldId>`, the comment as
// `resolution`; the buttons field is drawn apart (AnswerButtons), in the row of the form's own buttons, so the comment is
// written before a click submits. `problems` are the required fields the form could not send, by field id.
export function AnswerFormFields({ form, problems = {}, recommended = null, showComment = true }: { form: AnswerForm; problems?: Record<string, string>; recommended?: string | null; showComment?: boolean }) {
  return (
    <div className="answer-fields">
      {form.fields.filter((field) => field.kind !== "buttons").map((field) => <AnswerFieldControl key={field.id} field={field} problem={problems[field.id]} recommended={recommended} />)}
      {showComment && <textarea name="resolution" rows={2} aria-label="Comment" placeholder="Comment (optional)" />}
    </div>
  );
}
