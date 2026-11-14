// The open fix task of a review: what the review page shows in place of its "Fix all in a task" button.
export interface OpenFixTask {
  id: string;
  pbiId: number | null;
  title: string;
  status: "open" | "in-progress" | "blocked";
  /** The comments the task carries, from the marker on its note's last line. */
  commentIds: string[];
}
