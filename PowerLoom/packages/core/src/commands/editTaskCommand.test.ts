import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import type { TaskEdit } from "../models/TaskEdit";
import { editTaskCommand } from "./editTaskCommand";

const LONG = "x".repeat(15_000);

function contextOf(answer: unknown, edits: TaskEdit[]): CommandContext {
  const powerloom = { editTask: async (edit: TaskEdit) => (edits.push(edit), answer) };

  return { powerloom } as unknown as CommandContext;
}

// The API holds the limit of each task type (4,000 characters, 20,000 for an implementation or a fix task): the command asks no database for the type.
describe("task.edit's text limit", () => {
  const edit = { adoId: null, itemId: "XT-1", title: "Fix", description: LONG };

  it("is the API's: the command passes a long text on and gives the API's refusal back as it is", async () => {
    const edits: TaskEdit[] = [];
    const refusal = { ok: false, error: "Description: 1 to 4000 characters required." };

    assert.deepEqual(await editTaskCommand.run(contextOf({ ok: true, value: "XT-1" }, edits), edit), { ok: true, value: { itemId: "XT-1" } });
    assert.deepEqual(await editTaskCommand.run(contextOf(refusal, edits), edit), { ok: false, error: "Description: 1 to 4000 characters required." });
    assert.deepEqual(edits.map((sent) => sent.description.length), [15_000, 15_000]);
  });

  it("stops at 20,000 characters in the input, whatever the task", () => {
    assert.equal(editTaskCommand.input.safeParse({ ...edit, description: "x".repeat(20_000) }).success, true);
    assert.equal(editTaskCommand.input.safeParse({ ...edit, description: "x".repeat(20_001) }).success, false);
  });
});
