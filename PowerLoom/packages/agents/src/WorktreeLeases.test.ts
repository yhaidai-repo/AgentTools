import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WorktreeLeases } from "./WorktreeLeases";

const FEATURE = { path: "/cache/.worktrees/vault/app/feature-1-totals", repo: "app", branch: "feature/1-totals" };
const OTHER_BRANCH = { path: "/cache/.worktrees/vault/app/feature-2-tax", repo: "app", branch: "feature/2-tax" };

describe("WorktreeLeases", () => {
  it("gives a free branch to the first run, the same run again, and refuses a second run on it after its wait", async () => {
    const leases = new WorktreeLeases();

    assert.deepEqual(await leases.acquire(FEATURE, "7"), { ok: true });
    assert.deepEqual(await leases.acquire(FEATURE, "7"), { ok: true });

    const refused = await leases.acquire(FEATURE, "8", { waitMs: 20 });

    assert.equal(refused.ok, false);
    assert.match(refused.ok ? "" : refused.reason, /Branch feature\/1-totals of app is in use by run 7/);
    assert.equal(leases.holder(FEATURE.path), "7");
  });

  it("makes two runs on one branch take turns: the second gets it when the first run ends", async () => {
    const leases = new WorktreeLeases();
    const order: string[] = [];

    await leases.acquire(FEATURE, "7");

    const second = leases.acquire(FEATURE, "8", { waitMs: 5_000 }).then((answer) => order.push(`second ${answer.ok}`));

    await new Promise((resolve) => setTimeout(resolve, 20));
    order.push("first ends");
    assert.deepEqual(leases.release("7"), [FEATURE.path]);
    await second;

    assert.deepEqual(order, ["first ends", "second true"]);
    assert.equal(leases.holder(FEATURE.path), "8");
  });

  it("lets two runs on two branches go on at once", async () => {
    const leases = new WorktreeLeases();

    assert.deepEqual(await leases.acquire(FEATURE, "7"), { ok: true });
    assert.deepEqual(await leases.acquire(OTHER_BRANCH, "8", { waitMs: 0 }), { ok: true });
    assert.equal(leases.holder(FEATURE.path), "7");
    assert.equal(leases.holder(OTHER_BRANCH.path), "8");
  });

  it("ignores a release by a run that holds nothing, and stops waiting when the waiting run is stopped", async () => {
    const leases = new WorktreeLeases();
    const stop = new AbortController();

    await leases.acquire(FEATURE, "7");
    assert.deepEqual(leases.release("9"), []);

    const waiting = leases.acquire(FEATURE, "8", { waitMs: 5_000, signal: stop.signal });

    stop.abort();

    const answer = await waiting;

    assert.equal(answer.ok, false);
    assert.match(answer.ok ? "" : answer.reason, /stopped while waiting for branch feature\/1-totals/);
  });
});
