import { holdItemIdOf, type WorktreeLeases } from "@powerloom/agents";
import type { HeldWorktree } from "@agenttools/runtime";
import type { FinishedHold } from "./models/FinishedHold";
import type { HoldRepos } from "./models/HoldRepos";
import type { OpenHandOvers } from "./models/OpenHandOvers";

// How many holds one pass releases: each one is a git call or two, and the next pass takes the rest.
export const HOLDS_RELEASED_PER_PASS = 50;

// PowerLoom's holds whose hand-over task is no longer being worked on (F-137), in one query for all of them.
export async function finishedHoldsOf(held: readonly HeldWorktree[], openHandOvers: OpenHandOvers): Promise<FinishedHold[]> {
  const named = held.flatMap((hold) => withItemId(hold));

  if (named.length === 0) {
    return [];
  }

  const open = await openHandOvers(named.map((hold) => hold.itemId));

  return named.filter((hold) => !open.has(hold.itemId));
}

function withItemId(hold: HeldWorktree): FinishedHold[] {
  const itemId = holdItemIdOf(hold.reason);

  return itemId === null ? [] : [{ path: hold.path, itemId }];
}

// A closed hand-over is not "the person is done with the folder" (it may be cancelled or dismissed): a worktree with uncommitted changes or commits no remote has stays held.
export async function releaseFinishedHold(repos: HoldRepos, hold: FinishedHold): Promise<boolean> {
  const kept = await repos.releaseWhenNothingUnsaved(hold.path);

  console.log(kept === null ? `released the worktree ${hold.path}: its hand-over ${hold.itemId} is closed` : `kept the worktree ${hold.path} held: its hand-over ${hold.itemId} is closed, but ${kept}`);

  return kept === null;
}

// The sweep takes each branch's lease while it releases, so it never unlocks a worktree a run is opening; a branch a run has is left for the next pass. The cap counts the
// holds released, so worktrees that stay held can't use it up.
export async function releaseFinishedHolds(repos: HoldRepos, finished: readonly FinishedHold[], leases: WorktreeLeases): Promise<void> {
  let released = 0;

  for (const hold of finished) {
    if (released >= HOLDS_RELEASED_PER_PASS) {
      return;
    }

    released += (await releaseUnderLease(repos, hold, leases)) ? 1 : 0;
  }
}

async function releaseUnderLease(repos: HoldRepos, hold: FinishedHold, leases: WorktreeLeases): Promise<boolean> {
  const owner = `hold-sweep:${hold.path}`;
  const lease = await leases.acquire({ path: hold.path, repo: "", branch: hold.path }, owner, { waitMs: 0 });

  if (!lease.ok) {
    return false;
  }

  try {
    return await releaseFinishedHold(repos, hold);
  } catch (error) {
    console.error(`releasing the worktree ${hold.path} failed:`, error);

    return false;
  } finally {
    leases.release(owner);
  }
}
