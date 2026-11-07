import { KeyedLeases } from "./KeyedLeases";
import type { LeaseAnswer } from "./models/LeaseAnswer";
import type { LeaseWait } from "./models/LeaseWait";
import type { WorktreeToLease } from "./models/WorktreeToLease";

// How long a writer waits for another run on the same repo and branch before it refuses.
export const WORKTREE_LEASE_WAIT_MS = 5 * 60_000;

// One run per repo and branch at a time: two runs on one branch would share its worktree. A writer takes the lease when
// it opens its workspace and the runner frees it when the run ends. Keyed by the worktree's folder, which is what the
// runs would share (two branch names that fold to one folder share it too), so two branches never wait for each other.
export class WorktreeLeases {
  private readonly leases = new KeyedLeases();

  holder(path: string): string | null {
    return this.leases.holder(path);
  }

  async acquire(worktree: WorktreeToLease, owner: string, wait: LeaseWait = {}): Promise<LeaseAnswer> {
    const taken = await this.leases.acquire(worktree.path, owner, { ...wait, waitMs: wait.waitMs ?? WORKTREE_LEASE_WAIT_MS });

    return taken.ok ? taken : { ok: false, reason: this.refusal(worktree, taken.holder, taken.stopped) };
  }

  /** Frees every worktree the owner holds (the run ended); a release by someone else is ignored. */
  release(owner: string): string[] {
    return this.leases.release(owner);
  }

  private refusal(worktree: WorktreeToLease, holder: string, stopped: boolean): string {
    return stopped
      ? `The run was stopped while waiting for branch ${worktree.branch} of ${worktree.repo}, in use by run ${holder}.`
      : `Branch ${worktree.branch} of ${worktree.repo} is in use by run ${holder}; it is free again when that run ends. Try again later.`;
  }
}
