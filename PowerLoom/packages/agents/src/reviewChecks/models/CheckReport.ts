import type { CheckFinding } from "./CheckFinding";
import type { CheckStatus } from "./CheckStatus";

/** What a review's checks found: the warnings and errors the change adds (errors first, capped), how many more there were, and each check's status. */
export interface CheckReport {
  checks: CheckStatus[];
  findings: CheckFinding[];
  /** Findings beyond the cap, not listed. */
  omitted: number;
  /** What the reader should know about the run as a whole (the base could not be built, the head failed to build offline). */
  notes: string[];
}
