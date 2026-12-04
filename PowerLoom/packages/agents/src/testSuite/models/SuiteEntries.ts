import type { SuiteEntry } from "./SuiteEntry";

// A report's cases split into what the suite can keep, and what it can't (with why), each by the case's position in the report.
export interface SuiteEntries {
  entries: SuiteEntry[];
  unsaved: { index: number; title: string; reason: string }[];
}
