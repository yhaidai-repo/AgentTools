import type { TaskEntryRef } from "./TaskEntryRef";
import type { TaskPill } from "./TaskPill";

// The page of the Tasks list the database found: the entries to load, and what the pager and the pills say.
export interface TaskEntryPage {
  refs: TaskEntryRef[];
  /** Entries per pill, across all pages. */
  counts: ReadonlyMap<TaskPill, number>;
  /** Entries that wait on you before the chosen period starts (0 without a period): the hint under the pills. */
  olderYou: number;
  /** The page shown (the requested one, held to the last). */
  page: number;
  size: number;
  pages: number;
  /** Entries under the chosen pill. */
  total: number;
}
