import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Outcome } from "../models/Outcome";
import { DiskGuard } from "./DiskGuard";
import type { DiskWatch } from "./DiskWatch";

const EVERY_MS = 10;

// A disk whose measurements are `answers` in turn (the last one repeats): a verdict, or an error the exec failed with.
function disk(...answers: (Outcome<null> | Error)[]): { watch: DiskWatch; measured: () => number } {
  let measured = 0;
  const watch = {
    recheck: async (): Promise<Outcome<null>> => {
      const answer = answers[Math.min(measured++, answers.length - 1)];

      if (answer instanceof Error) {
        throw answer;
      }

      return answer;
    },
    overCapReason: "the workspace uses 500 MB, over its 100 MB cap",
  };

  return { watch: watch as unknown as DiskWatch, measured: () => measured };
}

const UNDER: Outcome<null> = { ok: true, value: null };
const OVER: Outcome<null> = { ok: false, reason: "over" };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const notFound = () => Object.assign(new Error("no such container"), { statusCode: 404 });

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

  it("takes a measurement that fails (no process can be forked, du printed nothing) as over the cap, and stops the sandbox", async () => {
    const reasons: string[] = [];
    const guard = new DiskGuard(disk(UNDER, new Error("du printed no total (exit code 126): Cannot fork")).watch, async (reason) => { reasons.push(reason); }, EVERY_MS);

    guard.watch();
    await pause(EVERY_MS * 8);

    assert.ok(reasons.length >= 1);
    assert.match(reasons[0], /could not be measured \(du printed no total.*Cannot fork\), which is taken as over the cap/);
    guard.unwatch();
  });

  it("takes a measurement that never answers as one that failed, and stops the sandbox", async () => {
    const hung = { recheck: () => new Promise(() => undefined), overCapReason: "" } as unknown as DiskWatch;
    const reasons: string[] = [];
    const guard = new DiskGuard(hung, async (reason) => { reasons.push(reason); }, EVERY_MS, EVERY_MS * 3);

    guard.watch();
    await pause(EVERY_MS * 12);

    assert.ok(reasons.length >= 1);
    assert.match(reasons[0], /could not be measured \(the measurement took longer than 30 ms\)/);
    guard.unwatch();
  });

  it("gives up only when Docker says the container is gone", async () => {
    const { watch, measured } = disk(UNDER, notFound());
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
