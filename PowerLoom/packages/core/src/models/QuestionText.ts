// The text of a question a person is asked.
export interface QuestionText {
  question: string;
  why: string;
  options: string[];
  /** The option the agent recommends; one of `options`. */
  recommended?: string | null;
}
