import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, describe, it } from "node:test";
import { INVOKE_GRACE_MILLISECONDS } from "./limits";
import { actionFixture } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";

const SECRET = "password-1234";
const DECLARED = { writes: ["pbi.wait", "pbi.hang", "pbi.fail", "pbi.odd"] };
const CALL_ONCE = "succeed(await invoke(call.input.action, {}));";
const TIMED_OUT = "The action didn't finish within 2 seconds. A built-in call may still have completed:";

describe("a built-in action that goes wrong", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;
  const aborted: string[] = [];

  before(async () => {
    fixture = await actionFixture({
      effectOf: () => "write",
      invoke: async (name, _input, _context, signal) => {
        if (name === "pbi.fail") {
          throw new Error(`database refused ${SECRET}`);
        }

        if (name === "pbi.odd") {
          return { ok: true, value: 1n };
        }

        if (name === "pbi.hang") {
          return new Promise(() => {});
        }

        await once(signal, "abort");
        aborted.push(name);

        return { ok: true, value: "stopped" };
      },
      redactionValues: async () => [SECRET],
    });
  });
  after(() => fixture.remove());

  it("is told to stop when the time limit hits, and the error says it may have completed", async () => {
    const run = await fixture.run(CALL_ONCE, { declares: DECLARED, input: { action: "pbi.wait" }, timeoutSeconds: 2 });

    assert.deepEqual(run.outcome, { ok: false, error: `${TIMED_OUT} pbi.wait.` });
    assert.deepEqual(aborted, ["pbi.wait"]);
    assert.deepEqual(await fixture.leftBehind(), []);
  });

  it("is waited for only briefly when it ignores the signal", async () => {
    const started = Date.now();

    const run = await fixture.run(CALL_ONCE, { declares: DECLARED, input: { action: "pbi.hang" }, timeoutSeconds: 2 });

    const elapsed = Date.now() - started;

    assert.deepEqual(run.outcome, { ok: false, error: `${TIMED_OUT} pbi.hang.` });
    assert.ok(elapsed >= 2000 + INVOKE_GRACE_MILLISECONDS - 100 && elapsed < 2000 + INVOKE_GRACE_MILLISECONDS + 5000, `took ${elapsed} ms`);
  });

  it("is named when the script sent its result without waiting for it", async () => {
    const body = `send({ type: "invoke", id: 1, action: "pbi.hang", input: {} });\nsucceed("left early");`;

    const run = await fixture.run(body, { declares: DECLARED, timeoutSeconds: 2 });

    assert.deepEqual(run.outcome, { ok: false, error: `${TIMED_OUT} pbi.hang.` });
  });

  it("answers the script with a redacted error when it throws", async () => {
    const run = await fixture.run(CALL_ONCE, { declares: DECLARED, input: { action: "pbi.fail" } });

    assert.deepEqual(run.outcome, { ok: true, value: { ok: false, error: '"pbi.fail" failed: database refused [redacted]' } });
  });

  it("answers the script with an error when its outcome can't be sent", async () => {
    const run = await fixture.run(CALL_ONCE, { declares: DECLARED, input: { action: "pbi.odd" } });

    assert.ok(run.outcome.ok);
    assert.match((run.outcome.value as { error: string }).error, /^"pbi.odd" failed: .*BigInt/);
  });
});
