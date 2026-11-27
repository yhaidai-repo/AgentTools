import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { setTaskPriorityFromForm } from "../forms/taskForms";
import type { ActionContext } from "../models/ActionContext";
import { runAction } from "./runAction";
import { setTaskPriorityAction } from "./setTaskPriorityAction";

function recordingContext(sent: [string, number | null][]): ActionContext {
  const setTaskPriority = async (itemId: string, priority: number | null) => {
    sent.push([itemId, priority]);

    return { ok: true, value: itemId };
  };

  return { actor: "human", db: null, powerloom: { setTaskPriority } } as unknown as ActionContext;
}

function formOf(priority: string): FormData {
  const form = new FormData();

  form.set("itemId", "RT-1");
  form.set("priority", priority);

  return form;
}

describe("task_setPriority", () => {
  it("sets a priority and clears it with null", async () => {
    const sent: [string, number | null][] = [];

    const set = await runAction(setTaskPriorityAction, recordingContext(sent), { itemId: "RT-1", priority: 1 });
    await runAction(setTaskPriorityAction, recordingContext(sent), { itemId: "RT-1", priority: null });

    assert.deepEqual(set, { ok: true, value: { itemId: "RT-1", priority: 1 } });
    assert.deepEqual(sent, [["RT-1", 1], ["RT-1", null]]);
  });

  it("refuses a priority outside 1 to 5, and a call that names none", async () => {
    const sent: [string, number | null][] = [];

    for (const input of [{ itemId: "RT-1", priority: 0 }, { itemId: "RT-1", priority: 6 }, { itemId: "RT-1", priority: 1.5 }, { itemId: "RT-1" }]) {
      assert.equal((await runAction(setTaskPriorityAction, recordingContext(sent), input)).ok, false);
    }

    assert.equal(sent.length, 0);
  });

  it("reads the page's select, where None clears the priority", async () => {
    const sent: [string, number | null][] = [];

    const set = await setTaskPriorityFromForm(recordingContext(sent), formOf("4"));
    const cleared = await setTaskPriorityFromForm(recordingContext(sent), formOf(""));

    assert.deepEqual([set.message, cleared.message], ["Priority 4 saved.", "Priority cleared."]);
    assert.deepEqual(sent, [["RT-1", 4], ["RT-1", null]]);
  });
});
