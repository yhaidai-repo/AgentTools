import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CacheCount } from "../models/CacheCount";
import { RestoreBudget } from "./RestoreBudget";
import { RestoreTracker } from "./RestoreTracker";

const count = (packages: number): CacheCount => ({ nugetPackages: packages, bytes: packages * 1024 });

function trackerMeasuring(clock: { now: number }, measure: () => Promise<CacheCount | null>): RestoreTracker {
  const tracker = new RestoreTracker(new RestoreBudget(60_000), () => clock.now);

  tracker.copying(measure);

  return tracker;
}

describe("the package cache a restore's progress reports", () => {
  it("is measured once for readers that ask while a measure is running", async () => {
    const clock = { now: 0 };
    let measures = 0;
    let finish = (_count: CacheCount) => {};
    const tracker = trackerMeasuring(clock, () => { measures++; return new Promise((resolve) => { finish = resolve; }); });
    const baseline = tracker.planned(2);

    finish(count(10));
    await baseline;
    clock.now = 60_000;

    const first = tracker.progress();
    const second = tracker.progress();

    finish(count(15));

    assert.equal(measures, 2);
    assert.equal((await first).cache?.nugetPackages, 15);
    assert.equal((await second).cache?.nugetPackages, 15);
    assert.equal((await first).cache?.addedPackages, 5);
  });

  it("is reused for 30 seconds after a reader's measure, and measured again after", async () => {
    const clock = { now: 0 };
    let measures = 0;
    const tracker = trackerMeasuring(clock, async () => count(++measures * 10));

    await tracker.planned(1);

    assert.equal((await tracker.progress()).cache?.nugetPackages, 20);

    clock.now = 29_000;

    assert.equal((await tracker.progress()).cache?.nugetPackages, 20);
    assert.equal(measures, 2);

    clock.now = 31_000;

    assert.equal((await tracker.progress()).cache?.nugetPackages, 30);
    assert.equal(measures, 3);
  });

  it("is measured again after a measure that failed", async () => {
    const clock = { now: 0 };
    let measures = 0;
    const tracker = trackerMeasuring(clock, async () => { if (++measures === 2) { throw new Error("gone"); } return count(measures); });

    await tracker.planned(1);
    clock.now = 40_000;

    await assert.rejects(tracker.progress(), /gone/);

    assert.equal((await tracker.progress()).cache?.nugetPackages, 3);
  });
});
