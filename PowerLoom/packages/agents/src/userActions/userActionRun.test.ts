import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionCall, ActionHost, ActionRun, ActionScript } from "@powerloom/actions";
import { runAction, type ActionAgentRun, type ActionContext } from "@powerloom/core";
import type { DevHubAccess } from "../models/DevHubAccess";
import { devHubActionSecrets } from "./devHubActionSecrets";
import type { ActionProcessFactory } from "./models/ActionProcessFactory";
import { loadedEcho } from "./testing/loadedEcho";
import { userActionOf } from "./userActionOf";

const ANSWER: ActionRun = { outcome: { ok: true, value: "done" }, log: "", stderr: "" };

function echoRunning(processOf: ActionProcessFactory) {
  const action = userActionOf("work", loadedEcho(), processOf);

  assert.ok(action.ok);

  return action.value;
}

// The action's host and call, as the stub process got them.
async function runOf(context: ActionContext, input: unknown = { id: 7 }) {
  const seen: { host?: ActionHost; script?: ActionScript; call?: ActionCall } = {};
  const action = echoRunning((host) => ({ run: async (script, call) => (Object.assign(seen, { host, script, call }), ANSWER) }));

  const outcome = await runAction(action, context, input);

  return { ...seen, outcome };
}

const skillsContext = { actor: "chat:claude", skills: { names: async () => [], summaries: async () => [] } } as unknown as ActionContext;

describe("a user action's call", () => {
  it("runs the built script as the caller, in the action's vault", async () => {
    const run = await runOf(skillsContext);

    assert.deepEqual(run.outcome, ANSWER.outcome);
    assert.deepEqual(run.script, loadedEcho().script);
    assert.deepEqual(run.call, { input: { id: 7 }, context: { actor: "chat:claude", vault: "work", runId: null } });
  });

  it("names the agent run that makes it", async () => {
    const run = await runOf({ ...skillsContext, actor: "agent", run: { runId: 41 } as ActionAgentRun });

    assert.deepEqual(run.call?.context, { actor: "agent", vault: "work", runId: "41" });
  });

  it("doesn't start a process for input its schema refuses", async () => {
    const run = await runOf(skillsContext, { id: "seven" });

    assert.equal(run.outcome.ok, false);
    assert.equal(run.host, undefined);
  });

  it("reaches the built-ins through the caller's context", async () => {
    const { host } = await runOf(skillsContext);

    const answer = await host!.invoke("skill.list", {}, { actor: "chat:claude", vault: "work", runId: null }, new AbortController().signal);

    assert.deepEqual(answer, { ok: true, value: [] });
    assert.deepEqual([host!.effectOf("skill.list"), host!.effectOf("pbi.delete"), host!.effectOf("echo")], ["read", "destructive", null]);
  });

  it("gets the built-in's refusal of bad input and of a name it doesn't have", async () => {
    const { host } = await runOf(skillsContext);
    const call = { actor: "chat:claude", vault: "work", runId: null };
    const signal = new AbortController().signal;

    assert.equal((await host!.invoke("skill.get", { name: 7 }, call, signal)).ok, false);
    assert.deepEqual(await host!.invoke("nothing.here", {}, call, signal), { ok: false, error: 'There is no built-in action "nothing.here".' });
  });

  it("reads secrets and redaction values from the caller's DevHub", async () => {
    const client = {
      secretValue: async (name: string) => (name === "api-key" ? { ok: true, value: { value: "s3cret" } } : { ok: false, message: "No such secret.", denied: false }),
      redactionValues: async () => ({ ok: true, value: { values: ["pa55word"] } }),
    };
    const secrets = devHubActionSecrets({ client } as unknown as DevHubAccess);

    const { host } = await runOf({ ...skillsContext, secrets });

    assert.deepEqual(await host!.secretValue("api-key"), { ok: true, value: "s3cret" });
    assert.deepEqual(await host!.secretValue("other"), { ok: false, error: "No such secret." });
    assert.deepEqual(await host!.redactionValues(), ["pa55word"]);
  });

  it("has no secret where the caller's vault has no DevHub", async () => {
    const { host } = await runOf(skillsContext);

    const answer = await host!.secretValue("api-key");

    assert.equal(answer.ok, false);
    assert.deepEqual(await host!.redactionValues(), []);
  });
});
