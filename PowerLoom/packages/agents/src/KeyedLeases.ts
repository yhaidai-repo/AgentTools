import type { LeaseTaken } from "./models/LeaseTaken";
import type { LeaseWait } from "./models/LeaseWait";

// One holder per key at a time, in the runner process: a second owner that wants a held key waits for the release.
// DevHub use (keyed by the DevHub's URL) and a branch's worktree (keyed by its folder) are leased through it; each
// has its own instance, so their keys never meet.
export class KeyedLeases {
  private readonly holders = new Map<string, string>();
  private readonly waiters = new Map<string, Set<() => void>>();

  holder(key: string): string | null {
    return this.holders.get(key) ?? null;
  }

  /** The owner's lease on the key, at once when it is free or the owner's already, else after the holder releases it. */
  async acquire(key: string, owner: string, wait: LeaseWait & { waitMs: number }): Promise<LeaseTaken> {
    const deadline = Date.now() + wait.waitMs;
    let holder = this.otherHolder(key, owner);

    while (holder !== null && !wait.signal?.aborted && deadline > Date.now()) {
      await this.releasedWithin(key, deadline - Date.now(), wait.signal);
      holder = this.otherHolder(key, owner);
    }

    if (holder === null) {
      this.holders.set(key, owner);

      return { ok: true };
    }

    return { ok: false, holder, stopped: wait.signal?.aborted === true };
  }

  /** Frees every key the owner holds (the run ended); a release by someone else is ignored. */
  release(owner: string): string[] {
    const freed: string[] = [];

    for (const [key, holder] of this.holders) {
      if (holder === owner) {
        this.holders.delete(key);
        freed.push(key);
        this.wake(key);
      }
    }

    return freed;
  }

  private otherHolder(key: string, owner: string): string | null {
    const holder = this.holders.get(key);

    return holder === undefined || holder === owner ? null : holder;
  }

  private releasedWithin(key: string, ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const waiting = this.waiters.get(key) ?? new Set();
      const done = () => {
        clearTimeout(timer);
        waiting.delete(done);
        signal?.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);

      waiting.add(done);
      this.waiters.set(key, waiting);
      signal?.addEventListener("abort", done, { once: true });
    });
  }

  private wake(key: string): void {
    for (const waiter of [...(this.waiters.get(key) ?? [])]) {
      waiter();
    }
  }
}
