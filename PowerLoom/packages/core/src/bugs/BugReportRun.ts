// A run reports this many bugs; the rest go into its result.
export const MAX_BUGS_PER_RUN = 10;

// How many bugs a run has reported so far.
export class BugReportRun {
  private reported = 0;

  get isFull(): boolean {
    return this.reported >= MAX_BUGS_PER_RUN;
  }

  count(): void {
    this.reported += 1;
  }
}
