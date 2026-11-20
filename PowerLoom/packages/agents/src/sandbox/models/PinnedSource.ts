import type { RepoRef } from "@agenttools/runtime";

// A repo whose files a sandbox copy takes from one commit of the runner's clone (a branch only the runner has, pinned by its commit), not from the default branch's checkout.
// The runner still holds the repo; `checkout` is the cache's detached checkout of that commit and its removal.
export interface PinnedSource {
  repo: RepoRef;
  commit: string;
  checkout: {
    checkoutCommit(repo: RepoRef, commit: string, path: string): Promise<void>;
    removeCheckout(repo: RepoRef, path: string): Promise<void>;
  };
  /** Removes every checkout still there and releases the repo; idempotent. The runner calls it when the run ends: a copy whose archive was never read or cancelled would keep both. */
  dispose(): Promise<void>;
}
