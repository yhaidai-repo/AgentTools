import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, it } from "node:test";
import { withFileLock } from "./withFileLock";

const roots: string[] = [];

function lockPath(): string {
  const root = mkdtempSync(join(tmpdir(), "file-lock-"));

  roots.push(root);

  return join(root, "locks", "repo.json.lock");
}

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("withFileLock", () => {
  it("runs one action at a time", async () => {
    const path = lockPath();
    const events: string[] = [];
    const action = (name: string) => withFileLock(path, async () => {
      events.push(`${name} in`);
      await sleep(60);
      events.push(`${name} out`);
    });

    await Promise.all([action("a"), action("b"), action("c")]);

    assert.deepEqual(events.map((event) => event.split(" ")[1]), ["in", "out", "in", "out", "in", "out"]);
  });

  it("gives the lock back when the action fails", async () => {
    const path = lockPath();

    await assert.rejects(withFileLock(path, async () => { throw new Error("boom"); }), /boom/);

    assert.equal(existsSync(path), false);
    assert.equal(await withFileLock(path, async () => "again"), "again");
  });

  it("waits for a lock another process holds, and does not take a fresh one", async () => {
    const path = lockPath();
    let release: () => void = () => undefined;
    const held = withFileLock(path, () => new Promise<void>((resolve) => { release = resolve; }));
    const events: string[] = [];

    await sleep(30);
    const waiting = withFileLock(path, async () => { events.push("second"); });
    await sleep(200);

    assert.deepEqual(events, []);

    release();
    await Promise.all([held, waiting]);

    assert.deepEqual(events, ["second"]);
  });

  it("takes over a lock a dead process left, at the first call, whatever its age is beyond the stale limit", async () => {
    const path = lockPath();
    const old = new Date(Date.now() - 5 * 60_000);

    mkdirSync(path, { recursive: true });
    utimesSync(path, old, old);

    const started = Date.now();

    assert.equal(await withFileLock(path, async () => "taken over"), "taken over");
    assert.ok(Date.now() - started < 5000, "taken over, not waited out");
  });

  it("lets only one of several callers take over the same stale lock", async () => {
    const path = lockPath();
    const old = new Date(Date.now() - 5 * 60_000);
    const inside: number[] = [];
    let running = 0;

    mkdirSync(path, { recursive: true });
    utimesSync(path, old, old);

    const action = () => withFileLock(path, async () => {
      running += 1;
      inside.push(running);
      await sleep(40);
      running -= 1;
    });

    await Promise.all([action(), action(), action(), action()]);

    assert.equal(Math.max(...inside), 1);
  });
});
