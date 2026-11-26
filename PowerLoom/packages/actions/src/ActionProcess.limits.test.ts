import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { MAX_STDERR_BYTES, MAX_STDOUT_BYTES } from "./limits";
import { actionFixture } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";
import { timeLimitSeconds } from "./withinTimeLimit";

describe("the time limit", () => {
  it("is the manifest's, capped at 120 seconds", () => {
    assert.equal(timeLimitSeconds(5), 5);
    assert.equal(timeLimitSeconds(600), 120);
  });
});

describe("a script's limits", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;

  before(async () => {
    fixture = await actionFixture();
  });
  after(() => fixture.remove());

  it("kills a script that runs past its timeout", async () => {
    const run = await fixture.run("console.log(Deno.pid);\nwhile (true) {}", { timeoutSeconds: 2 });

    assert.deepEqual(run.outcome, { ok: false, error: "The action didn't finish within 2 seconds." });
    assertGone(Number(run.log));
  });

  it("accepts a large result under the output limit", async () => {
    const run = await fixture.run(`succeed("x".repeat(${MAX_STDOUT_BYTES - 1000}));`);

    assert.ok(run.outcome.ok);
    assert.equal((run.outcome.value as string).length, MAX_STDOUT_BYTES - 1000);
  });

  it("refuses a result over 1 MB", async () => {
    const run = await fixture.run(`succeed("x".repeat(${MAX_STDOUT_BYTES}));`);

    assert.deepEqual(run.outcome, { ok: false, error: `The action wrote more than ${MAX_STDOUT_BYTES} bytes of output.` });
  });

  it("refuses endless printed output and kills the script", async () => {
    const run = await fixture.run(`console.log(Deno.pid);\nwhile (true) { console.log("x".repeat(1000)); }`);

    assert.match(run.outcome.ok ? "" : run.outcome.error, /more than 1048576 bytes/);
    assert.ok(Buffer.byteLength(run.log) <= MAX_STDOUT_BYTES);
    assertGone(Number(run.log.split("\n")[0]));
  });

  it("ends a script that takes more than its heap", async () => {
    const body = `const kept = [];\nwhile (true) {\n  kept.push(new Array(100000).fill(kept.length + 0.5));\n}`;

    const run = await fixture.run(body, { maxHeapMegabytes: 64 });

    assert.deepEqual(run.outcome, { ok: false, error: "The action ended without a result." });
    assert.match(run.stderr, /heap/i);
  });

  it("caps stderr and still takes the result", async () => {
    const run = await fixture.run(`console.error("e".repeat(${MAX_STDERR_BYTES * 4}));\nsucceed("done");`);

    assert.deepEqual(run.outcome, { ok: true, value: "done" });
    assert.equal(run.stderr.length, MAX_STDERR_BYTES);
  });
});

function assertGone(pid: number): void {
  assert.ok(pid > 0);
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
}
