import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { handoff, localItem, type PowerLoomDb } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { askUserAboutMissingHandoffs, missingHandoffsTask, owedHandoffsOf } from "./requiredHandoffs";

type ItemRow = typeof localItem.$inferSelect;
type Row = Record<string, any>;

function taskWith(data: object, flowExecutionId: string | null = null): ItemRow {
  return { id: "DT-7-001", pbiId: 7, vault: "work", kind: "planning", flowExecutionId, data } as unknown as ItemRow;
}

function itemsOf(powerloom: ReturnType<typeof fakePowerLoom>): Row[] {
  return powerloom.steps.flatMap((step) => step.outputs.flatMap((output) => (output.kind === "items" ? (output.payload as { items: Row[] }).items : [])));
}

// The kinds of the tasks the task handed off to (a join of handoff and local_item), the open human tasks it already has,
// and the items PowerLoom is sent (numbering them HT-7-009).
function fakeDb(handedOffKinds: string[], openHumanTasks: Row[] = []) {
  const powerloom = fakePowerLoom({ results: [{ ids: ["HT-7-009"], created: [true] }] });
  const db = {
    select: () => ({
      from: (table: unknown) => (table === handoff
        ? { innerJoin: () => ({ where: async () => handedOffKinds.map((kind) => ({ kind })) }) }
        : { where: async () => openHumanTasks }),
    }),
  } as unknown as PowerLoomDb;

  mock.method(globalThis, "fetch", powerloom.fetcher);

  return { db, deps: { db, powerloomUrl: "http://powerloom.test" }, sent: () => itemsOf(powerloom) };
}

afterEach(() => mock.restoreAll());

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

  it("creates one human task under the blocked task, inside its execution, naming the missing calls and Continue", async () => {
    const { deps, sent } = fakeDb([]);

    const id = await askUserAboutMissingHandoffs(deps, flowTask, 12, ["implement", "test"]);
    const saved = sent();

    assert.equal(id, "HT-7-009");
    assert.equal(saved.length, 1);
    assert.deepEqual([saved[0].kind, saved[0].assignee, saved[0].parentId, saved[0].title], ["human", "human", "DT-7-001", "DT-7-001 must hand off to implement, test"]);
    assert.deepEqual([saved[0].flowExecutionId, saved[0].data.flowNodeId], ["FX-001", "plan"]);
    assert.match(saved[0].data.why, /ended without handing off to implement, test/);
    assert.match(saved[0].data.steps[0].action, /Continue DT-7-001 so its agent hands off to implement, test/);
  });

  it("doesn't ask again while its earlier task is open", async () => {
    const { deps, sent } = fakeDb([], [{ id: "HT-7-004" }]);

    assert.equal(await askUserAboutMissingHandoffs(deps, flowTask, 13, ["implement"]), "HT-7-004");
    assert.equal(sent().length, 0);
  });

  it("words the task for a person", () => {
    assert.equal(missingHandoffsTask("DT-7-001", ["implement"]).steps.length, 1);
  });
});
