import type { AnswerForm } from "@powerloom/core";

export interface QuestionDraft {
  question: string;
  why: string;
  options: string[];
  /** The option the agent recommends; one of `options`. */
  recommended?: string | null;
  /** The preset controls the person answers with, instead of free text. */
  form?: AnswerForm | null;
}
