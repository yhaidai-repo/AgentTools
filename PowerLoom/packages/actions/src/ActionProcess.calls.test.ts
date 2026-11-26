import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, beforeEach, describe, it } from "node:test";
import type { CalledActionEffect } from "./models/CalledActionEffect";
import { actionFixture, CALLER } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";

const EFFECTS: Record<string, CalledActionEffect> = { "pbi.read": "read", "pbi.update": "write", "pbi.delete": "destructive" };
const CALL_ONCE = "succeed(await invoke(call.input.action, { id: 7 }));";

describe("built-in actions a script asks for", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;
  const invoked: unknown[] = [];

  before(async () => {
    fixture = await actionFixture({
      effectOf: (name) => EFFECTS[name] ?? null,
      invoke: async (name, input, context) => {
        await delay(50);
        invoked.push({ name, input, context });

        return { ok: true, value: `${name} done` };
      },
    });
  });
  beforeEach(() => {
    invoked.length = 0;
  });
  after(() => fixture.remove());

  it("runs a declared read as the caller", async () => {
    const run = await fixture.run(CALL_ONCE, { declares: { reads: ["pbi.read"] }, input: { action: "pbi.read" } });

    assert.deepEqual(run.outcome, { ok: true, value: { ok: true, value: "pbi.read done" } });
    assert.deepEqual(invoked, [{ name: "pbi.read", input: { id: 7 }, context: CALLER }]);
  });

  it("runs declared write and destructive actions", async () => {
    const body = `succeed([await invoke("pbi.update", {}), await invoke("pbi.delete", {})]);`;

    const run = await fixture.run(body, { declares: { writes: ["pbi.update", "pbi.delete"] } });

    assert.equal(run.outcome.ok, true);
    assert.equal(invoked.length, 2);
  });

  const refusals = [
    { title: "an undeclared action", action: "pbi.read", declares: {}, error: /listed under "reads"/ },
    { title: "a write action listed under reads", action: "pbi.update", declares: { reads: ["pbi.update"] }, error: /write action must be listed under "writes"/ },
    { title: "a destructive action listed under reads", action: "pbi.delete", declares: { reads: ["pbi.delete"] }, error: /destructive action/ },
    { title: "a read action listed only under writes", action: "pbi.read", declares: { writes: ["pbi.read"] }, error: /read action/ },
    { title: "an action that isn't built in", action: "pbi.invent", declares: { reads: ["pbi.invent"] }, error: /no built-in action/ },
  ];

  for (const refusal of refusals) {
    it(`refuses ${refusal.title}`, async () => {
      const run = await fixture.run(CALL_ONCE, { declares: refusal.declares, input: { action: refusal.action } });

      assert.ok(run.outcome.ok);
      assert.match((run.outcome.value as { error: string }).error, refusal.error);
      assert.deepEqual(invoked, []);
    });
  }

  it("waits for a started action before it reports the result", async () => {
    const body = `send({ type: "invoke", id: 1, action: "pbi.update", input: {} });\nsucceed("left early");`;

    const run = await fixture.run(body, { declares: { writes: ["pbi.update"] } });

    assert.deepEqual(run.outcome, { ok: true, value: "left early" });
    assert.equal(invoked.length, 1);
  });

  it("treats printed text shaped like a message as log", async () => {
    const forged = JSON.stringify({ type: "invoke", id: 1, action: "pbi.delete", input: {} });

    const run = await fixture.run(`console.log(call.input.text);\nsucceed("done");`, { declares: { writes: ["pbi.delete"] }, input: { text: forged } });

    assert.deepEqual(run.outcome, { ok: true, value: "done" });
    assert.equal(run.log, forged);
    assert.deepEqual(invoked, []);
  });

  it("refuses a result that isn't an outcome", async () => {
    const run = await fixture.run("done({ value: 1 });");

    assert.equal(run.outcome.ok, false);
    assert.match(run.outcome.ok ? "" : run.outcome.error, /must return an outcome/);
  });
});
