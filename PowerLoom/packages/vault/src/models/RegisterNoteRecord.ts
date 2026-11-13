import type { RecordWorkReference } from "./RecordWorkContext";
// One record read from a project's open-questions, known-issues or facts register note (the vault rules' record layout).
export interface RegisterNoteRecord {
  workItems?: RecordWorkReference[];
  id: string;
  title: string;
  /** Open, Resolved, Fixed…; empty when the record has no metadata line. */
  status: string;
  resolved: boolean;
  created: string | null;
  updated: string | null;
  /** A fact's date of the next re-check (`Re-check after`); other records have none. */
  recheckAfter?: string;
  /** A fact's `Checked in` line: the file, symbol or note it was checked in. */
  checkedIn?: string;
  /** A stale fact's `Stale because` line: why it no longer holds. */
  staleBecause?: string;
}
