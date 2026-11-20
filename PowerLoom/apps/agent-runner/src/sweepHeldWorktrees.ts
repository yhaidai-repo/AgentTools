import type { RepoCache } from "@agenttools/runtime";
import type { WorktreeLeases } from "@powerloom/agents";
import { finishedHoldsOf, releaseFinishedHolds } from "./finishedHolds";
import type { OpenHandOvers } from "./models/OpenHandOvers";

type SweptCache = Pick<RepoCache, "heldWorktrees" | "releaseWhenNothingUnsaved">;

// Releases the holds whose hand-over task is closed, without waiting for a run of that branch (a shipped PBI's branch never runs again). Run at the runner's start and on an interval.
export async function sweepHeldWorktrees(caches: readonly SweptCache[], openHandOvers: OpenHandOvers, leases: WorktreeLeases): Promise<void> {
  for (const cache of caches) {
    await sweepCache(cache, openHandOvers, leases);
  }
}

// One vault's failure (its cache, or the query) is logged and does not skip the others.
async function sweepCache(cache: SweptCache, openHandOvers: OpenHandOvers, leases: WorktreeLeases): Promise<void> {
  try {
    await releaseFinishedHolds(cache, await finishedHoldsOf(await cache.heldWorktrees(), openHandOvers), leases);
  } catch (error) {
    console.error("sweeping a vault's held worktrees failed:", error);
  }
}
