import type { HandoffGate, HandoffIntent } from "@powerloom/db";

// The parts of a hand_off call its own checks read.
export interface HandoffRequest {
  to: string;
  item: "task" | "question";
  intent: HandoffIntent;
  gate: HandoffGate;
  /** For a question: the question itself. */
  goal: string;
  /** For a question: why it matters. */
  reason: string;
  options: string[];
  recommended: string | null;
  /** For a question: only the user may answer it. */
  user_decides?: boolean;
  blocking: boolean;
  steps: unknown[];
  form?: unknown | null;
  package: { body: string; results: string[]; items: string[] };
  /** new:<n> of what the run made earlier, that must close first. */
  depends_on: string[];
  /** Items that existed before the run that the receiver can't start until they close. */
  blocked_by: string[];
}
