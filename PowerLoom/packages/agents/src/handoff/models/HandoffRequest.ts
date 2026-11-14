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
  steps: unknown[];
  form?: unknown | null;
  package: { results: string[]; items: string[] };
}
