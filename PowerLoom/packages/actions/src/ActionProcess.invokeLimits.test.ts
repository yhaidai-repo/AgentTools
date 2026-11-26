import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, beforeEach, describe, it } from "node:test";
import { MAX_INVOKES } from "./limits";
import { actionFixture } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";

const SECRET = 'pa"ss-word-1234';
const LISTED = "listed-elsewhere-5678";
const DECLARED = { writes: ["pbi.update"], secrets: ["api-key"] };
const CALL_REPEATEDLY = `
  const answers = [];

  for (let number = 0; number < call.input.times; number++) {
    answers.push(await invoke("pbi.update", { number }));
  }

  succeed(answers);
`;

describe("what a script may send to a built-in action", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;
  const invoked: unknown[] = [];

  before(async () => {
    fixture = await actionFixture({
      effectOf: () => "write",
      invoke: async (_, input) => {
        invoked.push(input);
        await delay(10);

        return { ok: true, value: "updated" };
      },
      secretValue: async () => ({ ok: true, value: SECRET }),
      redactionValues: async () => [LISTED],
    });
  });
  beforeEach(() => {
    invoked.length = 0;
  });
  after(() => fixture.remove());

  const leaks = [
    { title: "a secret of the call", input: `{ text: "key: " + call.secrets["api-key"] }` },
    { title: "a secret as a name", input: `{ [call.secrets["api-key"]]: 1 }` },
    { title: "a secret printed as JSON inside text", input: `{ text: JSON.stringify({ key: call.secrets["api-key"] }) }` },
    { title: "a listed redaction value", input: `{ list: [["${LISTED}"]] }` },
  ];

  for (const leak of leaks) {
    it(`refuses an input holding ${leak.title}`, async () => {
      const run = await fixture.run(`succeed(await invoke("pbi.update", ${leak.input}));`, { declares: DECLARED });

      assert.deepEqual(run.outcome, { ok: true, value: { ok: false, error: `"pbi.update" wasn't run: its input holds a secret value.` } });
      assert.match(run.log, /^"pbi.update" wasn't run: .* Input: .*\[redacted\]/);
      assert.ok(!run.log.includes("ss-word-1234") && !run.log.includes(LISTED));
      assert.deepEqual(invoked, []);
    });
  }

  it("runs an input without a secret", async () => {
    const run = await fixture.run(`succeed(await invoke("pbi.update", { text: "plain" }));`, { declares: DECLARED });

    assert.deepEqual(run.outcome, { ok: true, value: { ok: true, value: "updated" } });
    assert.deepEqual(invoked, [{ text: "plain" }]);
    assert.equal(run.log, "");
  });

  it(`refuses the call after the first ${MAX_INVOKES} and lets the script go on`, async () => {
    const run = await fixture.run(CALL_REPEATEDLY, { declares: DECLARED, input: { times: MAX_INVOKES + 2 } });

    assert.ok(run.outcome.ok);
    const answers = run.outcome.value as { ok: boolean; error?: string }[];

    assert.equal(answers.filter((answer) => answer.ok).length, MAX_INVOKES);
    assert.match(answers[MAX_INVOKES].error ?? "", /at most 20 built-in actions/);
    assert.equal(answers.length, MAX_INVOKES + 2);
    assert.equal(invoked.length, MAX_INVOKES);
  });

  it("holds the limit for requests that all run at once", async () => {
    const body = `
      for (let id = 1; id <= call.input.times; id++) {
        send({ type: "invoke", id, action: "pbi.update", input: { id } });
      }

      let accepted = 0;

      for (let answer = 0; answer < call.input.times; answer++) {
        accepted += (await receive()).outcome.ok ? 1 : 0;
      }

      succeed(accepted);
    `;

    const run = await fixture.run(body, { declares: DECLARED, input: { times: MAX_INVOKES * 3 } });

    assert.deepEqual(run.outcome, { ok: true, value: MAX_INVOKES });
    assert.equal(invoked.length, MAX_INVOKES);
  });

  it("takes the limit of the run, counting refused requests", async () => {
    const body = `succeed([await invoke("pbi.update", { text: "${LISTED}" }), await invoke("pbi.update", {}), await invoke("pbi.update", {})]);`;

    const run = await fixture.run(body, { declares: DECLARED, maxInvokes: 2 });

    assert.ok(run.outcome.ok);
    assert.deepEqual((run.outcome.value as { ok: boolean }[]).map((answer) => answer.ok), [false, true, false]);
    assert.equal(invoked.length, 1);
  });
});
