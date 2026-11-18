import type { CheckFinding } from "./CheckFinding";

/** What one check printed in one tree. */
export interface TreeFindings {
  findings: CheckFinding[];
  hasErrors: boolean;
  /** The output was cut, so findings may be missing. */
  truncated: boolean;
}
