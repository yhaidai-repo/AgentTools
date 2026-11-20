import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HeldWorktree } from "@agenttools/runtime";
import { WorktreeLeases, holdReason } from "@powerloom/agents";
import { HOLDS_RELEASED_PER_PASS } from "./finishedHolds";
import { sweepHeldWorktrees } from "./sweepHeldWorktrees";

class FakeCache {
  readonly released: string[] = [];
  readonly unsaved: Record<string, string> = {};

  constructor(private readonly held: HeldWorktree[]) {}

  async heldWorktrees(): Promise<HeldWorktree[]> {
    return this.held;
  }

  async releaseWhenNothingUnsaved(path: string): Promise<string | null> {
    if (this.unsaved[path]) {
      return this.unsaved[path];
    }

    this.released.push(path);

    return null;
  }
}

const closedHold = { path: "/w/app/closed", reason: holdReason("HT-1-001") };
const openHold = { path: "/w/app/open", reason: holdReason("HT-1-002") };
const byHand = { path: "/w/app/by-hand", reason: "mine" };
const onlyOpen = async (): Promise<ReadonlySet<string>> => new Set(["HT-1-002"]);

describe("sweepHeldWorktrees", () => {
  it("releases the clean hold of a closed hand-over without any run on its branch, and leaves the others", async () => {
    const cache = new FakeCache([closedHold, openHold, byHand]);

    await sweepHeldWorktrees([cache], onlyOpen, new WorktreeLeases());

    assert.deepEqual(cache.released, ["/w/app/closed"]);
  });

  it("keeps a closed hand-over's worktree that has unsaved work", async () => {
    const cache = new FakeCache([closedHold]);

    cache.unsaved[closedHold.path] = "it has uncommitted changes";
    await sweepHeldWorktrees([cache], onlyOpen, new WorktreeLeases());

    assert.deepEqual(cache.released, []);
  });

  it("goes on to the next vault when one vault's sweep fails", async () => {
    const cache = new FakeCache([closedHold]);
    const failing = { heldWorktrees: async () => { throw new Error("no clone"); }, releaseWhenNothingUnsaved: async () => null };

    await sweepHeldWorktrees([failing, cache], onlyOpen, new WorktreeLeases());

    assert.deepEqual(cache.released, [closedHold.path]);
  });

  it("goes on to the next vault when the query fails", async () => {
    const cache = new FakeCache([closedHold]);
    let calls = 0;

    await sweepHeldWorktrees([new FakeCache([closedHold]), cache], async () => { calls += 1; if (calls === 1) { throw new Error("db down"); } return new Set(); }, new WorktreeLeases());

    assert.deepEqual(cache.released, [closedHold.path]);
  });

  it("is not used up by holds that stay held", async () => {
    const dirty = Array.from({ length: HOLDS_RELEASED_PER_PASS + 5 }, (_, index) => ({ path: `/w/app/dirty-${index}`, reason: holdReason(`HT-2-${index}`) }));
    const cache = new FakeCache([...dirty, closedHold]);

    dirty.forEach((hold) => { cache.unsaved[hold.path] = "it has uncommitted changes"; });
    await sweepHeldWorktrees([cache], async () => new Set(), new WorktreeLeases());

    assert.deepEqual(cache.released, [closedHold.path]);
  });

  it("leaves a worktree a run holds the lease of, and frees its own lease afterwards", async () => {
    const cache = new FakeCache([closedHold]);
    const leases = new WorktreeLeases();

    await leases.acquire({ path: closedHold.path, repo: "app", branch: "b" }, "run-1");
    await sweepHeldWorktrees([cache], onlyOpen, leases);

    assert.deepEqual(cache.released, []);

    leases.release("run-1");
    await sweepHeldWorktrees([cache], onlyOpen, leases);

    assert.deepEqual(cache.released, [closedHold.path]);
    assert.equal(leases.holder(closedHold.path), null);
  });
});
