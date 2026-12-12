import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiskReading } from "../models/DiskReading";
import { DiskGuard } from "./DiskGuard";
import type { DiskWatch } from "./DiskWatch";

const EVERY_MS = 10;
const UNKNOWN_LIMIT_MS = 200;

// A disk with a cap of 100 MB, whose last size and measurement time are given, and whose measurements are `answers` in turn (the last one repeats).
function sizedDisk(lastMegabytes: number | null, lastDurationMs: number, ...answers: DiskReading[]): { watch: DiskWatch; measured: () => number } {
  let measured = 0;
  const watch = {
    capMb: 100,
    lastMegabytes,
    lastDurationMs,
    recheck: async (): Promise<DiskReading> => answers[Math.min(measured++, answers.length - 1)],
  };

  return { watch: watch as unknown as DiskWatch, measured: () => measured };
}

function disk(...answers: DiskReading[]): { watch: DiskWatch; measured: () => number } {
  return sizedDisk(80, 0, ...answers);
}

const UNDER: DiskReading = { kind: "within" };
const OVER: DiskReading = { kind: "over", reason: "the workspace uses 500 MB, over its 100 MB cap" };
const UNKNOWN: DiskReading = { kind: "unknown", reason: "du printed no total (exit code 126): Cannot fork" };
const GONE: DiskReading = { kind: "gone" };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("DiskGuard", () => {
  it("stops the sandbox, with the reason, the first time a measurement is over the cap", async () => {
    const reasons: string[] = [];
    const guard = new DiskGuard(disk(UNDER, OVER).watch, async (reason) => { reasons.push(reason); }, EVERY_MS);
    const started = Date.now();

    guard.watch();
    await pause(EVERY_MS * 8);

    assert.ok(reasons.length >= 1);
    assert.equal(reasons[0], "the workspace uses 500 MB, over its 100 MB cap");
    assert.equal(guard.stoppedSince(started), true);
    assert.equal(guard.stopReason, reasons[0]);
  });

  it("leaves the sandbox alone under the cap, and keeps measuring for as long as it lives, with or without anything running", async () => {
    const { watch, measured } = disk(UNDER);
    let stops = 0;
    const guard = new DiskGuard(watch, async () => { stops++; }, EVERY_MS);
    const started = Date.now();

    guard.watch();
    await pause(EVERY_MS * 4);

    const first = measured();

    await pause(EVERY_MS * 6);

    assert.equal(stops, 0);
    assert.equal(guard.stoppedSince(started), false);
    assert.ok(first >= 2 && measured() > first + 2);
    guard.unwatch();
  });

  it("measures once a minute while the sandbox uses less than half its cap", async () => {
    const { watch, measured } = sizedDisk(10, 0, UNDER);
    const guard = new DiskGuard(watch, async () => undefined, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 6);
    guard.unwatch();

    assert.equal(measured(), 1);
  });

  it("waits three times as long as the last measurement took", async () => {
    const { watch, measured } = sizedDisk(80, 50, UNDER);
    const guard = new DiskGuard(watch, async () => undefined, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 4);
    guard.unwatch();

    assert.equal(measured(), 1);
  });

  it("leaves the sandbox running while the size has not been unknown too long, and measures again", async () => {
    const { watch, measured } = disk(UNKNOWN);
    let stops = 0;
    const guard = new DiskGuard(watch, async () => { stops++; }, EVERY_MS, undefined, 60_000);

    guard.watch();
    await pause(EVERY_MS * 8);
    guard.unwatch();

    assert.equal(stops, 0);
    assert.ok(measured() >= 2);
  });

  it("counts the unknown time from the last good measurement", async () => {
    const { watch, measured } = disk(...Array.from({ length: 100 }, (_, turn) => (turn % 3 === 2 ? UNDER : UNKNOWN)));
    let stops = 0;
    const guard = new DiskGuard(watch, async () => { stops++; }, EVERY_MS, undefined, UNKNOWN_LIMIT_MS);

    guard.watch();
    await pause(UNKNOWN_LIMIT_MS * 2);
    guard.unwatch();

    assert.ok(measured() >= 6);
    assert.equal(stops, 0);
  });

  it("still stops the sandbox when a measurement after an unknown one is over the cap", async () => {
    const reasons: string[] = [];
    const guard = new DiskGuard(disk(UNKNOWN, OVER).watch, async (reason) => { reasons.push(reason); }, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 8);
    guard.unwatch();

    assert.equal(reasons[0], "the workspace uses 500 MB, over its 100 MB cap");
  });

  it("stops the sandbox, with the reason, once the size has been unknown too long", async () => {
    const reasons: string[] = [];
    const guard = new DiskGuard(disk(UNKNOWN).watch, async (reason) => { reasons.push(reason); }, EVERY_MS, undefined, UNKNOWN_LIMIT_MS);

    guard.watch();
    await pause(UNKNOWN_LIMIT_MS / 2);

    const early = reasons.length;

    await pause(UNKNOWN_LIMIT_MS * 2);
    guard.unwatch();

    assert.equal(early, 0);
    assert.match(reasons[0], /could not be measured for \d+ s \(du printed no total.*Cannot fork\), so its disk cap cannot be enforced/);
  });

  it("counts a measurement that never answers against the unknown time, and waits no longer than what is left of it", async () => {
    const hung = { capMb: 100, lastMegabytes: null, lastDurationMs: 0, recheck: () => new Promise(() => undefined), unknown: (reason: string): DiskReading => ({ kind: "unknown", reason }) } as unknown as DiskWatch;
    const reasons: string[] = [];
    const guard = new DiskGuard(hung, async (reason) => { reasons.push(reason); }, EVERY_MS, 60_000, UNKNOWN_LIMIT_MS);

    guard.watch();
    await pause(UNKNOWN_LIMIT_MS * 2);
    guard.unwatch();

    assert.match(reasons[0] ?? "", /the measurement took longer than \d+ ms/);
  });

  it("does not start another measurement while a timed-out one is still running", async () => {
    let started = 0;
    const hung = { capMb: 100, lastMegabytes: null, lastDurationMs: 0, recheck: () => { started++; return new Promise(() => undefined); }, unknown: (reason: string): DiskReading => ({ kind: "unknown", reason }) } as unknown as DiskWatch;
    const guard = new DiskGuard(hung, async () => undefined, EVERY_MS, EVERY_MS, 60_000);

    guard.watch();
    await pause(EVERY_MS * 8);
    guard.unwatch();

    assert.equal(started, 1);
  });

  it("tries a stop it decided again without measuring, until the sandbox is gone", async () => {
    const { watch, measured } = disk(OVER, UNDER);
    let attempts = 0;
    const guard = new DiskGuard(watch, async () => { attempts++; }, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 8);
    guard.unwatch();

    assert.ok(attempts >= 2);
    assert.equal(measured(), 1);
  });

  it("gives up only when Docker says the container is gone", async () => {
    const { watch, measured } = disk(UNDER, GONE);
    let stops = 0;
    const guard = new DiskGuard(watch, async () => { stops++; }, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 6);

    const after = measured();

    await pause(EVERY_MS * 5);

    assert.equal(stops, 0);
    assert.equal(measured(), after);
  });

  it("tries again at the next measurement when stopping the sandbox failed, and does not let the failure escape", async () => {
    let attempts = 0;
    const guard = new DiskGuard(disk(OVER).watch, async () => { attempts++; throw new Error("device busy"); }, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 8);

    assert.ok(attempts >= 2);
    guard.unwatch();
  });

  it("stops measuring while a removal is under way, and starts again if the removal did not happen, but only for a sandbox that was watched", async () => {
    const { watch, measured } = disk(UNDER);
    const guard = new DiskGuard(watch, async () => undefined, EVERY_MS);

    guard.resume();
    await pause(EVERY_MS * 3);

    assert.equal(measured(), 0, "a sandbox no command ever ran in is not watched");

    guard.watch();
    await pause(EVERY_MS * 3);
    guard.unwatch();

    const suspended = measured();

    await pause(EVERY_MS * 3);

    assert.equal(measured(), suspended);

    guard.resume();
    await pause(EVERY_MS * 4);
    guard.unwatch();

    assert.ok(measured() > suspended);
  });

  it("does not blame a call that started after the stop for it", async () => {
    const guard = new DiskGuard(disk(OVER).watch, async () => undefined, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 4);
    guard.unwatch();

    assert.equal(guard.stoppedSince(Date.now() + 1), false);
  });
});
