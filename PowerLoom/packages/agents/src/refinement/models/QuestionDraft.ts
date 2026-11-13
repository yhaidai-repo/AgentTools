import type { AnswerForm } from "@powerloom/core";

export interface QuestionDraft {
  question: string;
  why: string;
  options: string[];
  /** The preset controls the person answers with, instead of free text. */
  form?: AnswerForm | null;
}
