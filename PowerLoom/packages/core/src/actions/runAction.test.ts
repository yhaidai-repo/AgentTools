import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { PersonsYes } from "../models/PersonsYes";
import { runAction } from "./runAction";

function counted(changes: Partial<Action<object, string>>, runs: string[] = []): Action<object, string> {
  return { name: "echo", description: "Echoes.", input: z.object({}), run: async () => (runs.push("run"), { ok: true, value: "done" }), ...changes };
}

function actedBy(actor: string, answer?: Outcome<PersonsYes>, asked: string[] = []): ActionContext {
  const approver = answer && { askToRun: async (action: { name: string }) => (asked.push(action.name), answer) };

  return { actor, ...(approver ? { approver } : {}) } as ActionContext;
}

const DONE: Outcome<void> = { ok: true, value: undefined };
const YES: Outcome<PersonsYes> = { ok: true, value: { take: async () => DONE } };

describe("an action that needs a person's yes", () => {
  it("runs once the person it asks says yes", async () => {
    const asked: string[] = [];

    const outcome = await runAction(counted({ needsPersonYes: true }), actedBy("chat:claude-code", YES, asked), {});

    assert.deepEqual(outcome, { ok: true, value: "done" });
    assert.deepEqual(asked, ["echo"]);
  });

  it("doesn't run when the person doesn't say yes", async () => {
    const runs: string[] = [];
    const no: Outcome<PersonsYes> = { ok: false, error: "echo didn't run: you didn't choose Run." };

    const outcome = await runAction(counted({ needsPersonYes: true }, runs), actedBy("chat:claude-code", no), {});

    assert.deepEqual(outcome, no);
    assert.deepEqual(runs, []);
  });

  it("is refused where nobody can be asked, a chat's actor name being no yes", async () => {
    const runs: string[] = [];

    for (const actor of ["chat:claude-code", "human"]) {
      const outcome = await runAction(counted({ needsPersonYes: true }, runs), actedBy(actor), {});

      assert.deepEqual(outcome, { ok: false, error: "echo needs a person's yes, and this caller can't ask for it, so it didn't run." }, actor);
    }

    assert.deepEqual(runs, []);
  });

  it("asks with the call's input as the action reads it, an agent run's caller too", async () => {
    const asked: unknown[] = [];
    const approver = { askToRun: async (_action: unknown, input: unknown) => (asked.push(input), YES) };
    const action = counted({ needsPersonYes: true, input: z.object({ id: z.number(), mode: z.string().default("full") }) });

    await runAction(action, { actor: "agent:planning", approver } as unknown as ActionContext, { id: 7 });

    assert.deepEqual(asked, [{ id: 7, mode: "full" }]);
  });

  it("takes the yes just before it runs, and doesn't run when the yes can't be taken", async () => {
    const runs: string[] = [];
    const gone: Outcome<void> = { ok: false, error: "echo didn't run: another call used the yes." };
    const yesOf = (taken: Outcome<void>): Outcome<PersonsYes> => ({ ok: true, value: { take: async () => (runs.push("take"), taken) } });

    const ran = await runAction(counted({ needsPersonYes: true }, runs), actedBy("chat:claude-code", yesOf(DONE)), {});
    const refused = await runAction(counted({ needsPersonYes: true }, runs), actedBy("chat:claude-code", yesOf(gone)), {});

    assert.deepEqual([ran.ok, refused, runs], [true, gone, ["take", "run", "take"]]);
  });

  it("leaves the yes to an action that takes it itself, once what it runs has started", async () => {
    const steps: string[] = [];
    const yes: Outcome<PersonsYes> = { ok: true, value: { take: async () => (steps.push("take"), DONE) } };
    const action = counted({
      needsPersonYes: true,
      takesPersonsYes: true,
      run: async (context) => {
        steps.push("start");
        await context.takePersonsYes!();

        return { ok: true, value: "done" };
      },
    });

    await runAction(action, actedBy("chat:claude-code", yes), {});

    assert.deepEqual(steps, ["start", "take"]);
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
