import type { AnswerValue } from "@powerloom/core";

// What a question suggests to go on with.
export interface SuggestedDefault {
  /** The suggestion in words, as the recorded assumption names it. */
  summary: string;
  /** The form's answers by field id; empty for a question without a form. */
  values: Record<string, AnswerValue>;
}
