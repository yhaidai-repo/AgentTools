import { handOverCommitMessage } from "@agenttools/runtime";
import type { SnapshotOwner } from "@powerloom/core";
import type { RunWorktreeSlot } from "./models/RunWorktreeSlot";

// A writer that saved what its run built names the run's one hand-over commit, `#<id> <summary>` (KI-023, user rule "few commits, message
// `#<id> <summary>` only"): when the run ends, the runner folds the run's commits into it (WorkspaceResolver, squashBranch). A later call replaces
// the message. It is kept on the slot, so a continued run's replayed call names it before the worktree is open. Null for a run without a slot.
export function askHandOverCommit(slot: RunWorktreeSlot | null | undefined, owner: SnapshotOwner, summary: string): string | null {
  if (!slot) {
    return null;
  }

  slot.handOverCommit = handOverCommitMessage(owner.pbiId ?? owner.taskId ?? "", summary);

  return slot.handOverCommit;
}
