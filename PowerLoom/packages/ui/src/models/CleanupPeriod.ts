import type { CleanupPeriodField } from "./CleanupPeriodField";

// One keep period of an area: the setting it saves and the sentence its select completes.
export interface CleanupPeriod {
  field: CleanupPeriodField;
  sentence: string;
  /** The period this one can't be shorter than. */
  atLeast?: CleanupPeriodField;
  /** "Never delete" is accepted whatever `atLeast` holds. */
  canAlwaysBeNever?: boolean;
}
