import type { SkippedCheck } from "./SkippedCheck";
import type { TreeFindings } from "./TreeFindings";

/** One check in one tree: what it printed, or why that is not known. */
export type TreeRun = TreeFindings | SkippedCheck;
