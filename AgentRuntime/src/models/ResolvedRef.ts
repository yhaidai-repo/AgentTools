// A branch or commit the repo tools read: what the agent asked for and the commit it is now.
export interface ResolvedRef {
  ref: string;
  commit: string;
  /** Where the commit comes from when it is not simply the remote's: "local, not pushed" or "local, diverged from origin". */
  note?: string;
  /** Said when a sandboxed run's newest commits of this branch are not in the clone yet. */
  pendingImport?: string;
}
