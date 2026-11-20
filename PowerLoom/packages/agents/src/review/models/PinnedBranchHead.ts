import type { pullRequest } from "@powerloom/db";

/** A runner review's pull request row with its head pinned to the commit the branch is at now, and what to tell the reviewer about where that commit comes from. */
export interface PinnedBranchHead {
  pr: typeof pullRequest.$inferSelect;
  note: string | null;
}
