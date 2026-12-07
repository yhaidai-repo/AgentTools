import type { LintInput } from "./LintInput";

export interface LintChangeInput extends LintInput {
  /** The note before the edit; null for a new one. */
  previous: string | null;
}
