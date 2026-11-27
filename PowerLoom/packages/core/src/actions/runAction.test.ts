import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import { runAction } from "./runAction";

function counted(changes: Partial<Action<object, string>>, runs: string[] = []): Action<object, string> {
  return { name: "echo", description: "Echoes.", input: z.object({}), run: async () => (runs.push("run"), { ok: true, value: "done" }), ...changes };
}

function actedBy(actor: string, answer?: Outcome<void>, asked: string[] = []): ActionContext {
  const approver = answer && { askToRun: async (action: { name: string }) => (asked.push(action.name), answer) };

  return { actor, ...(approver ? { approver } : {}) } as ActionContext;
}

const YES: Outcome<void> = { ok: true, value: undefined };

describe("an action that needs a person's yes", () => {
  it("runs once the person it asks says yes", async () => {
    const asked: string[] = [];

    const outcome = await runAction(counted({ needsPersonYes: true }), actedBy("chat:claude-code", YES, asked), {});

    assert.deepEqual(outcome, { ok: true, value: "done" });
    assert.deepEqual(asked, ["echo"]);
  });

  it("doesn't run when the person doesn't say yes", async () => {
    const runs: string[] = [];
    const no: Outcome<void> = { ok: false, error: "echo didn't run: you didn't choose Run." };

    const outcome = await runAction(counted({ needsPersonYes: true }, runs), actedBy("chat:claude-code", no), {});

    assert.deepEqual(outcome, no);
    assert.deepEqual(runs, []);
  });

  it("is refused where nobody can be asked, a chat's actor name being no yes", async () => {
    const runs: string[] = [];

    for (const actor of ["chat:claude-code", "human"]) {
      const outcome = await runAction(counted({ needsPersonYes: true }, runs), actedBy(actor), {});

      assert.deepEqual(outcome, { ok: false, error: "echo needs your yes; this chat can't ask, run it from PowerLoom (approval comes with A6)." }, actor);
    }

    assert.deepEqual(runs, []);
  });

  it("is refused in an agent run, even where something could answer", async () => {
    const asked: string[] = [];

    const outcome = await runAction(counted({ needsPersonYes: true }), actedBy("agent", YES, asked), {});

    assert.deepEqual(outcome, { ok: false, error: "echo needs a person's yes; approval in agent runs comes with A6." });
    assert.deepEqual(asked, []);
  });

  it("asks nobody for a call its input refuses", async () => {
    const asked: string[] = [];
    const action = counted({ needsPersonYes: true, input: z.object({ id: z.number() }) });

    const outcome = await runAction(action, actedBy("chat:claude-code", YES, asked), {});

    assert.equal(outcome.ok, false);
    assert.deepEqual(asked, []);
  });

  it("is the only one that asks: one that says it needs none runs", async () => {
    assert.deepEqual(await runAction(counted({ needsPersonYes: false }), actedBy("agent"), {}), { ok: true, value: "done" });
  });
});
