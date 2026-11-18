import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handoff, localItem, type PowerLoomDb } from "@powerloom/db";
import { askUserAboutMissingHandoffs, missingHandoffsTask, owedHandoffsOf } from "./requiredHandoffs";

type ItemRow = typeof localItem.$inferSelect;
type Row = Record<string, any>;

function taskWith(data: object, flowExecutionId: string | null = null): ItemRow {
  return { id: "DT-7-001", pbiId: 7, vault: "work", kind: "planning", flowExecutionId, data } as unknown as ItemRow;
}

// The kinds of the tasks the task handed off to (a join of handoff and local_item), the open human tasks it already has,
// and what gets inserted.
function fakeDb(handedOffKinds: string[], openHumanTasks: Row[] = []) {
  const saved: Row[] = [];
  const db = {
    select: () => ({
      from: (table: unknown) => (table === handoff
        ? { innerJoin: () => ({ where: async () => handedOffKinds.map((kind) => ({ kind })) }) }
        : { where: async () => openHumanTasks }),
    }),
    execute: async () => ({ rows: [{ id: "HT-7-009" }] }),
    insert: () => ({ values: async (value: Row) => { saved.push(value); } }),
  } as unknown as PowerLoomDb;

  return { db, saved };
}

describe("owedHandoffsOf", () => {
  const required = { runConfig: { createTasks: ["implement", "research"], mustHandOff: ["implement", "test"] } };

  it("lists the required calls no run of the task has handed off to", async () => {
    assert.deepEqual(await owedHandoffsOf(fakeDb(["research"]).db, taskWith(required)), ["implement", "test"]);
    assert.deepEqual(await owedHandoffsOf(fakeDb(["implement", "research"]).db, taskWith(required)), ["test"]);
    assert.deepEqual(await owedHandoffsOf(fakeDb(["test", "implement"]).db, taskWith(required)), []);
  });

  it("owes nothing to a task without a run config or without required calls, and never reads the hand-offs", async () => {
    const unread = { select: () => { throw new Error("not read"); } } as unknown as PowerLoomDb;

    assert.deepEqual(await owedHandoffsOf(unread, taskWith({})), []);
    assert.deepEqual(await owedHandoffsOf(unread, taskWith({ runConfig: { createTasks: ["research"], mustHandOff: [] } })), []);
  });
});

describe("askUserAboutMissingHandoffs", () => {
  const flowTask = taskWith({ flowNodeId: "plan" }, "FX-001");

  it("creates one human task under the blocked task, inside its execution, naming the missing calls and Re-run", async () => {
    const { db, saved } = fakeDb([]);

    const id = await askUserAboutMissingHandoffs(db, flowTask, 12, ["implement", "test"]);

    assert.equal(id, "HT-7-009");
    assert.equal(saved.length, 1);
    assert.deepEqual([saved[0].kind, saved[0].assignee, saved[0].parentId, saved[0].title], ["human", "human", "DT-7-001", "DT-7-001 must hand off to implement, test"]);
    assert.deepEqual([saved[0].flowExecutionId, saved[0].data.flowNodeId], ["FX-001", "plan"]);
    assert.match(saved[0].data.why, /ended without handing off to implement, test/);
    assert.match(saved[0].data.steps[0].action, /Re-run DT-7-001 so its agent hands off to implement, test/);
  });

  it("doesn't ask again while its earlier task is open", async () => {
    const { db, saved } = fakeDb([], [{ id: "HT-7-004" }]);

    assert.equal(await askUserAboutMissingHandoffs(db, flowTask, 13, ["implement"]), "HT-7-004");
    assert.equal(saved.length, 0);
  });

  it("words the task for a person", () => {
    assert.equal(missingHandoffsTask("DT-7-001", ["implement"]).steps.length, 1);
  });
});
