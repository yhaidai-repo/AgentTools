import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Outcome } from "../models/Outcome";
import { DiskGuard } from "./DiskGuard";
import type { DiskWatch } from "./DiskWatch";

const EVERY_MS = 10;

// A disk that is over its cap from the `overAfter`-th measurement on.
function diskOver(overAfter: number): { disk: DiskWatch; measured: () => number } {
  let measured = 0;
  const disk = { recheck: async (): Promise<Outcome<null>> => (++measured > overAfter ? { ok: false, reason: "over" } : { ok: true, value: null }) };

  return { disk: disk as unknown as DiskWatch, measured: () => measured };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("DiskGuard", () => {
  it("stops everything that runs the first time a measurement while something runs is over the cap, and says it did", async () => {
    const { disk } = diskOver(2);
    let stops = 0;
    const guard = new DiskGuard(disk, async () => { stops++; }, () => true, EVERY_MS);
    const started = Date.now();

    guard.watch();
    await pause(EVERY_MS * 8);

    assert.ok(stops >= 1);
    assert.equal(guard.stoppedSince(started), true);
  });

  it("leaves what runs alone while the disk is under its cap", async () => {
    const { disk } = diskOver(Number.MAX_SAFE_INTEGER);
    let stops = 0;
    const guard = new DiskGuard(disk, async () => { stops++; }, () => true, EVERY_MS);
    const started = Date.now();

    guard.watch();
    await pause(EVERY_MS * 5);

    assert.equal(stops, 0);
    assert.equal(guard.stoppedSince(started), false);
  });

  it("measures nothing once nothing runs, and starts again when something runs again", async () => {
    const { disk, measured } = diskOver(Number.MAX_SAFE_INTEGER);
    let busy = true;
    const guard = new DiskGuard(disk, async () => undefined, () => busy, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 4);
    busy = false;
    await pause(EVERY_MS * 3);

    const idle = measured();

    await pause(EVERY_MS * 4);

    assert.equal(measured(), idle);

    busy = true;
    guard.watch();
    await pause(EVERY_MS * 4);

    assert.ok(measured() > idle);
  });

  it("does not blame a command that started after the stop for it", async () => {
    const { disk } = diskOver(0);
    const guard = new DiskGuard(disk, async () => undefined, () => true, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 4);

    assert.equal(guard.stoppedSince(Date.now() + 1), false);
  });
});
