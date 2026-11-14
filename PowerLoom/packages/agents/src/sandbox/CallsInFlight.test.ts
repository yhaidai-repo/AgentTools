import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CallsInFlight } from "./CallsInFlight";

describe("CallsInFlight", () => {
  it("is busy while a call runs and not once it ends, also when it fails", async () => {
    const calls = new CallsInFlight();
    let busyDuring = false;

    await calls.track(1_000, async () => { busyDuring = calls.isBusy(); });
    await calls.track(1_000, async () => { throw new Error("failed"); }).catch(() => undefined);

    assert.equal(busyDuring, true);
    assert.equal(calls.isBusy(), false);
  });

  it("counts a call only until its timeout and a grace have passed, so one that never ends cannot switch the process look off for good", async () => {
    const calls = new CallsInFlight();
    const never = calls.track(1_000, () => new Promise<void>(() => undefined));

    assert.equal(calls.isBusy(), true);
    assert.equal(calls.isBusy(Date.now() + 1_000 + 29_000), true, "within the grace");
    assert.equal(calls.isBusy(Date.now() + 1_000 + 31_000), false, "past the timeout and the grace");

    void never;
  });

  it("stays busy while any one of several calls runs", async () => {
    const calls = new CallsInFlight();
    let release: () => void = () => undefined;
    const first = calls.track(1_000, () => new Promise<void>((resolve) => { release = resolve; }));

    await calls.track(1_000, async () => undefined);

    assert.equal(calls.isBusy(), true);

    release();
    await first;

    assert.equal(calls.isBusy(), false);
  });
});
