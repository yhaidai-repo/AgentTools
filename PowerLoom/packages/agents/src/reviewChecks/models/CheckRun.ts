import type { CheckFinding } from "./CheckFinding";
import type { SkippedCheck } from "./SkippedCheck";

/** One check on the change: the findings it adds and what the reader should know about them, or why it was skipped. */
export type CheckRun = { findings: CheckFinding[]; notes: string[]; truncated: boolean } | SkippedCheck;
