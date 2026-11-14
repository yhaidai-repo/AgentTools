import type { AnswerForm } from "@powerloom/core";

// An open question or known issue the tech-writer found; the user reviews it before anything reaches a register.
export interface FindingDraft {
  type: "question" | "issue";
  project: string;
  title: string;
  /** What was found: 1-2 sentences. */
  text: string;
  /** What it changes if left as it is: 1-2 sentences. */
  impact: string;
  /** What the person should do about it: 1-2 sentences. */
  action: string;
  /** References or links that back it: RUN-/TASK- refs, note paths, URLs. */
  evidence: string[];
  default: string[];
  options: string[];
  /** The preset controls the user answers with, instead of free text. */
  form?: AnswerForm | null;
}
