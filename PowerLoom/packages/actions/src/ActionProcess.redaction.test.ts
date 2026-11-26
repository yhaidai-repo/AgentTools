import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { MAX_STDERR_BYTES } from "./limits";
import { Redactor } from "./Redactor";
import { actionFixture } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";

const SECRET = 'pa"ss-word-1234';
const OTHER = "listed-elsewhere-5678";
const DECLARED = { declares: { secrets: ["api-key"] } };

describe("redaction", () => {
  it("replaces a longer value before one it contains", () => {
    assert.equal(new Redactor(["abc", "abcdef"]).text("abcdef abc"), "[redacted] [redacted]");
  });

  it("drops the first part of a secret at the end of cut text", () => {
    assert.equal(new Redactor([SECRET]).cutText(`before ${SECRET.slice(0, 9)}`), "before ");
  });

  it("ignores empty values", () => {
    assert.equal(new Redactor([""]).text("plain"), "plain");
  });

  it("finds a secret wherever a value holds it", () => {
    const redactor = new Redactor([SECRET, "4321"]);

    assert.equal(redactor.redactedJson({ text: JSON.stringify([SECRET]) }), '{"text":"[\\"[redacted]\\"]"}');
    assert.equal(redactor.redactedJson({ pin: 4321 }), '{"pin":[redacted]}');
    assert.equal(redactor.redactedJson({ [SECRET]: [SECRET] }), '{"[redacted]":["[redacted]"]}');
    assert.equal(redactor.redactedJson({ text: 'plain "quoted"' }), null);
    assert.equal(redactor.redactedJson(undefined), null);
  });
});

describe("secrets of a call", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;

  before(async () => {
    fixture = await actionFixture({
      secretValue: async (name) => (name === "api-key" ? { ok: true, value: SECRET } : { ok: false, error: "unknown" }),
      redactionValues: async () => [OTHER],
    });
  });
  after(() => fixture.remove());

  it("reach the script and are redacted from the result and the logs", async () => {
    const body = `
      const key = call.secrets["api-key"];
      console.log("log " + key + " ${OTHER}");
      console.log(JSON.stringify({ key }));
      console.error("stderr " + key);
      succeed({ length: key.length, list: [key, "${OTHER}"], [key]: "as a name" });
    `;

    const run = await fixture.run(body, DECLARED);

    assert.deepEqual(run.outcome, { ok: true, value: { length: SECRET.length, list: ["[redacted]", "[redacted]"], "[redacted]": "as a name" } });
    assert.equal(run.log, 'log [redacted] [redacted]\n{"key":"[redacted]"}');
    assert.equal(run.stderr.trim(), "stderr [redacted]");
  });

  it("are redacted from an error", async () => {
    const run = await fixture.run(`done({ ok: false, error: "bad key " + call.secrets["api-key"] });`, DECLARED);

    assert.deepEqual(run.outcome, { ok: false, error: "bad key [redacted]" });
  });

  it("are not left half readable where stderr is cut", async () => {
    const body = `Deno.stderr.writeSync(new TextEncoder().encode("e".repeat(${MAX_STDERR_BYTES - 6}) + call.secrets["api-key"]));\nsucceed(1);`;

    const run = await fixture.run(body, DECLARED);

    assert.equal(run.stderr.length, MAX_STDERR_BYTES - 6);
    assert.match(run.stderr, /^e+$/);
  });

  it("the script doesn't declare are not passed", async () => {
    const run = await fixture.run("succeed(call.secrets);");

    assert.deepEqual(run.outcome, { ok: true, value: {} });
  });
});
