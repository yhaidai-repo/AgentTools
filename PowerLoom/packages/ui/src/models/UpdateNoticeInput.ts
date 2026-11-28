import type { UpdateStatus } from "@powerloom/core";

// What the popup knows: the last status PowerLoom sent (null before the first), since when it hasn't answered (null
// while it answers), whether this page has watched an update, and what Later was clicked for.
export interface UpdateNoticeInput {
  status: UpdateStatus | null;
  unreachableSinceMs: number | null;
  sawUpdate: boolean;
  laterCommit: string | null;
  laterProblem: string | null;
  nowMs: number;
}
