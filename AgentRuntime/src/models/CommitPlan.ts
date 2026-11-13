/** A segment's part in a shell command that commits, as the commit check reads it. */
export interface CommitPlan {
  /** Paths the segment names. */
  named: string[];
  /** Whether the segment adds more than the index holds. */
  stagesBroadly: boolean;
}
