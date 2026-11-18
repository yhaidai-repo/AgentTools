/** What became of one check of a review: it ran (its findings are the ones the change adds, possibly none), or it was skipped and why. */
export interface CheckStatus {
  name: string;
  skipped: string | null;
  /** Findings the change adds, before the cap on what the review reports. */
  added: number;
  /** The sandbox cut the command's output, so findings may be missing. */
  truncated: boolean;
}
