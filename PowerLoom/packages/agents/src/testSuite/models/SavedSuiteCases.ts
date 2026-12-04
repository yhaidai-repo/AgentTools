import type { SuiteChange } from "../../autotest/models/SuiteChange";

// What saving a run's cases to the suite came to: each planned case's id (`<repo folder>/CASE-nnn`, null where nothing was saved), whether
// everything reached the vault, and why not when it didn't.
export interface SavedSuiteCases {
  ids: (string | null)[];
  saved: boolean;
  problem: string | null;
  changes: SuiteChange[];
}
