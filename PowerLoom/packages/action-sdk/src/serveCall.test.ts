import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import { describeAction } from "./describeAction.ts";
import type { ActionDefinition } from "./models/ActionDefinition.ts";
import { scriptedHost } from "./testing/scriptedHost.ts";
import { serveCall } from "./serveCall.ts";

const GREET: ActionDefinition<{ name: string; times: number }> = {
  input: z.object({ name: z.string(), times: z.number().default(1) }),
  run: async (context, input) => ({ ok: true, value: `${context.actor} greets ${input.name} x${input.times}` }),
};

describe("serving a call", () => {
  it("runs the action with the parsed input and sends its outcome", async () => {
    const host = scriptedHost({ name: "Ann" });

    await serveCall(GREET, host.channel);

    assert.deepEqual(host.sent, [{ type: "result", nonce: "nonce-1", outcome: { ok: true, value: "agent:tester greets Ann x1" } }]);
  });

  it("answers invalid input as an error without running the action", async () => {
    const host = scriptedHost({ name: 5 });

    await serveCall(GREET, host.channel);

    assert.match(host.errorSent(), /name/);
  });

  it("answers a thrown error as an error", async (context) => {
    context.mock.method(console, "error", () => {});
    const host = scriptedHost({});

    await serveCall({ input: z.object({}), run: async () => Promise.reject(new Error("broke")) }, host.channel);

    assert.equal(host.errorSent(), "broke");
  });

  it("gives a declared secret and refuses any other", async (context) => {
    context.mock.method(console, "error", () => {});
    const host = scriptedHost({}, { "api-key": "value" });
    const action: ActionDefinition<object> = {
      input: z.object({}),
      run: async (script) => ({ ok: true, value: [script.secret("api-key"), script.secret("toString")] }),
    };

    await serveCall(action, host.channel);

    assert.match(host.errorSent(), /doesn't list the secret "toString"/);
  });

  it("matches each answer to the call that asked, in any order", async () => {
    const host = scriptedHost({});
    const action: ActionDefinition<object> = {
      input: z.object({}),
      run: async (script) => ({ ok: true, value: await Promise.all([script.call("pbi.read", 1), script.call("pbi.read", 2)]) }),
    };
    const served = serveCall(action, host.channel);

    await host.answer(2, { ok: true, value: "second" });
    await host.answer(1, { ok: false, error: "first failed" });
    await served;

    assert.deepEqual(host.resultSent(), { ok: true, value: [{ ok: false, error: "first failed" }, { ok: true, value: "second" }] });
  });

  it("ends a waiting call when the host closes the connection", async () => {
    const host = scriptedHost({});
    const action: ActionDefinition<object> = { input: z.object({}), run: async (script) => script.call("pbi.read", 1) };
    const served = serveCall(action, host.channel);

    host.close();
    await served;

    assert.match(host.errorSent(), /closed the connection/);
  });

  it("answers a call made after the host closed at once", { timeout: 2000 }, async () => {
    const host = scriptedHost({});
    const action: ActionDefinition<object> = {
      input: z.object({}),
      run: async (script) => {
        await script.call("pbi.read", 1);

        return script.call("pbi.read", 2);
      },
    };
    const served = serveCall(action, host.channel);

    host.close();
    await served;

    assert.match(host.errorSent(), /closed the connection/);
    assert.equal(host.sent.filter((message) => message.type === "invoke").length, 1);
  });
});

describe("describing an action", () => {
  it("prints the input as a caller sends it", () => {
    const { input } = JSON.parse(describeAction(GREET));

    assert.deepEqual(input.required, ["name"]);
    assert.equal(input.properties.times.default, 1);
  });
});
