/** One review of the execution's PBI or work branch, with its comments still to fix counted by severity (open and answered ones). */
export interface ExecutionReview {
  prId: number;
  title: string;
  /** Severity (blocker, major, minor, nit) to the number of open comments; empty for a review without any. */
  openComments: Record<string, number>;
}
