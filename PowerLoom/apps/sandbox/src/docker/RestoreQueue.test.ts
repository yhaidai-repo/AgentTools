import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { describe, it } from "node:test";
import type { Outcome } from "../models/Outcome";
import { RESTORE_CANCELLED, RestoreQueue } from "./RestoreQueue";

const restored: Outcome<string> = { ok: true, value: "restored" };

function held(): { work: () => Promise<Outcome<string>>; release: () => void; started: () => boolean } {
  let release = () => {};
  let started = false;
  const work = () => new Promise<Outcome<string>>((resolve) => {
    started = true;
    release = () => resolve(restored);
  });

  return { work, release: () => release(), started: () => started };
}

describe("a restore queue with signals", () => {
  it("answers a queued restore whose signal aborts at once, and never starts it", async () => {
    const queue = new RestoreQueue();
    const first = held();
    const running = queue.run("cache", first.work, new AbortController().signal);
    const aborting = new AbortController();
    let secondStarted = false;
    const second = queue.run("cache", async () => { secondStarted = true; return restored; }, aborting.signal);

    await new Promise((resolve) => setImmediate(resolve));
    aborting.abort();

    assert.deepEqual(await second, { ok: false, reason: RESTORE_CANCELLED });

    first.release();
    await running;
    await queue.run("cache", async () => restored, new AbortController().signal);

    assert.equal(secondStarted, false);
  });

  it("refuses a restore whose signal is aborted before it is asked for", async () => {
    const queue = new RestoreQueue();
    const aborted = AbortSignal.abort();
    let started = false;

    const answer = await queue.run("cache", async () => { started = true; return restored; }, aborted);

    assert.deepEqual(answer, { ok: false, reason: RESTORE_CANCELLED });
    assert.equal(started, false);
  });

  it("answers a running restore whose signal aborts at once, and keeps the volume's place until it has wound down", async () => {
    const queue = new RestoreQueue();
    const running = held();
    const aborting = new AbortController();
    const first = queue.run("cache", running.work, aborting.signal);
    const order: string[] = [];
    const next = queue.run("cache", async () => { order.push("next"); return restored; }, new AbortController().signal);

    await new Promise((resolve) => setImmediate(resolve));
    aborting.abort();

    assert.deepEqual(await first, { ok: false, reason: RESTORE_CANCELLED });

    await new Promise((resolve) => setImmediate(resolve));

    assert.deepEqual(order, []);

    running.release();
    await next;

    assert.deepEqual(order, ["next"]);
  });

  it("leaves nothing on a signal once the restore has answered, and forgets the volume", async () => {
    const queue = new RestoreQueue();
    const signal = new AbortController().signal;

    await queue.run("cache", async () => restored, signal);

    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(getEventListeners(signal, "abort").length, 0);
    assert.equal((queue as unknown as { tails: Map<string, unknown> }).tails.size, 0);
  });

  it("passes a failing restore's error on and lets the next one run", async () => {
    const queue = new RestoreQueue();
    const failed = queue.run("cache", async () => { throw new Error("feed down"); }, new AbortController().signal);
    const next = queue.run("cache", async () => restored, new AbortController().signal);

    await assert.rejects(failed, /feed down/);
    assert.deepEqual(await next, restored);
  });
});
