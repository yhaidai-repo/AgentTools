import type { AnswerForm } from "@powerloom/core";

// What decides whether a question has a suggested default an Auto run goes on with.
export interface AutoAnswerable {
  options: readonly string[];
  /** The option the asking agent recommends; null for none. */
  recommended?: string | null;
  /** Only the user may answer it, whatever it recommends. */
  userDecides?: boolean;
  /** The preset controls it is answered with, instead of the options alone. */
  form?: AnswerForm | null;
}
