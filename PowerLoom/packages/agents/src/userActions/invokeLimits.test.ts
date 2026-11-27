import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import type { ActionHost } from "@powerloom/actions";
import { findAction, runAction, type ActionContext } from "@powerloom/core";
import { ContextActionHost } from "./ContextActionHost";
import { pinnedToVault } from "./invokeLimits";
import { loadedEcho } from "./testing/loadedEcho";
import { userActionOf } from "./userActionOf";

const CALL = { actor: "chat:claude", vault: "work", runId: null };
const live = () => new AbortController().signal;

// What the built-ins write through, keeping what each call was given.
function writes() {
  const seen: unknown[] = [];
  const powerloom = {
    addRegisterRecord: async (vault: string) => (seen.push(vault), { ok: true, value: "KI-001" }),
    openChat: async (target: unknown) => (seen.push(target), { ok: true, value: {} }),
  };

  return { seen, context: { actor: "chat:claude", sessionVault: "work", powerloom, db: {} } as unknown as ActionContext };
}

function invoke(context: ActionContext, name: string, input: unknown = {}, signal = live()) {
  const host: ActionHost = new ContextActionHost(context);

  return host.invoke(name, input, CALL, signal);
}

async function refusalOf(context: ActionContext, name: string, input: unknown = {}): Promise<string> {
  const outcome = await invoke(context, name, input);

  assert.equal(outcome.ok, false, name);

  return outcome.ok ? "" : outcome.error;
}

const RECORD = { project: "pos", kind: "issues", title: "Wrong total", text: "Sums twice." };

describe("a user action in a session of another vault", () => {
  it("isn't run: no process starts, so it gets no secret and no built-in", async () => {
    let started = 0;
    const action = userActionOf("work", loadedEcho(), () => (started++, { run: async () => ({ outcome: { ok: true, value: null }, log: "", stderr: "" }) }));

    assert.ok(action.ok);
    const outcome = await runAction(action.value, { actor: "chat:claude", sessionVault: "personal" } as ActionContext, { id: 7 });

    assert.deepEqual(outcome, { ok: false, error: '"echo" is an action of vault work: a session of vault personal can\'t run it.' });
    assert.equal(started, 0);
  });
});

describe("a built-in a user action invokes", () => {
  it("gets the user action's vault, whatever vault the script names or leaves out", async () => {
    const { seen, context } = writes();

    await invoke(context, "register.add", { ...RECORD, vault: "other" });
    await invoke(context, "register.add", RECORD);

    assert.deepEqual(seen, ["work", "work"]);
  });

  it("gets it for a vault named deeper in the input too", () => {
    const pinned = pinnedToVault(findAction("chat.open")!, { target: { kind: "vault", vault: "other" } }, "work");

    assert.deepEqual(pinned, { target: { kind: "vault", vault: "work" } });
  });

  it("runs as the caller inside that vault, with the call's signal", async () => {
    const given: ActionContext[] = [];
    const run = mock.method(findAction("skill.list")!, "run", async (context: ActionContext) => (given.push(context), { ok: true, value: [] }));
    const signal = live();

    try {
      await invoke({ actor: "chat:claude" } as ActionContext, "skill.list", {}, signal);
    } finally {
      run.mock.restore();
    }

    assert.deepEqual([given[0].actor, given[0].sessionVault, given[0].signal === signal], ["chat:claude", "work", true]);
  });

  it("isn't run once the user action's call is over", async () => {
    const { seen, context } = writes();

    const outcome = await invoke(context, "register.add", RECORD, AbortSignal.abort());

    assert.equal(outcome.ok, false);
    assert.deepEqual(seen, []);
  });

  it("is never one of the SQL actions, which query whatever database the call names", async () => {
    const { context } = writes();

    for (const name of ["sql.query", "sql.describe", "sql.databases"]) {
      assert.match(await refusalOf(context, name, { vault: "work" }), /whichever database|database the call names/);
    }
  });

  it("is never actions.list", async () => {
    assert.equal(await refusalOf(writes().context, "actions.list", { vault: "work" }), 'A user action can\'t run "actions.list": it builds the vault\'s actions.');
  });

  it("isn't run when an id addresses it, so nothing of another vault is written", async () => {
    const { seen, context } = writes();

    assert.match(await refusalOf(context, "chat.open", { target: { kind: "item", itemId: "Q-1" } }), /addressed by a PBI, item or review id/);
    assert.match(await refusalOf(context, "register.add", { ...RECORD, context: { taskId: "RT-1" } }), /can't set "context"/);
    assert.deepEqual(seen, []);
  });

  it("may only read in an agent run, the writes it may call elsewhere included", async () => {
    const { seen, context } = writes();
    const agent = { ...context, actor: "agent" };

    assert.match(await refusalOf(agent, "register.add", RECORD), /runs may only read until A6/);
    assert.match(await refusalOf(agent, "failure.report"), /runs may only read until A6/);
    assert.match(await refusalOf(agent, "vault.trashDelete"), /runs may only read until A6/);
    assert.deepEqual(seen, []);
    assert.deepEqual(await invoke({ ...agent, skills: { names: async () => [], summaries: async () => [] } }, "skill.list"), { ok: true, value: [] });
  });
});
