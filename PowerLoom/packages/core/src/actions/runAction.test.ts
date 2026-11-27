import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import { runAction } from "./runAction";

function counted(changes: Partial<Action<object, string>>, runs: string[] = []): Action<object, string> {
  return { name: "echo", description: "Echoes.", input: z.object({}), run: async () => (runs.push("run"), { ok: true, value: "done" }), ...changes };
}

describe("an action that needs a person's yes", () => {
  it("is refused without running: nothing asks a person yet", async () => {
    const runs: string[] = [];

    const outcome = await runAction(counted({ needsPersonYes: true }, runs), {} as ActionContext, {});

    assert.deepEqual(outcome, { ok: false, error: "echo needs a person's yes; approval comes with A6." });
    assert.deepEqual(runs, []);
  });

  it("is the only one refused: one that says it needs none runs", async () => {
    assert.deepEqual(await runAction(counted({ needsPersonYes: false }), {} as ActionContext, {}), { ok: true, value: "done" });
  });
});
