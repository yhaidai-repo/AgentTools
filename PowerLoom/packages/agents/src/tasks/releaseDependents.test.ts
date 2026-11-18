import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localItem, statusHistory, type PowerLoomDb } from "@powerloom/db";
import { releaseDependents } from "./waiting";

// The first select is the blocked tasks that list the done task; each later one is the open-dependency check.
function releasingDb(blocked: Record<string, unknown>[], stillOpen: string[]) {
  const writes: { table: unknown; value: Record<string, unknown> }[] = [];
  let selects = 0;
  const db = {
    select: () => ({ from: () => ({ where: async () => (selects++ === 0 ? blocked : stillOpen.map((id) => ({ id }))) }) }),
    update: (table: unknown) => ({ set: (value: Record<string, unknown>) => ({ where: async () => { writes.push({ table, value }); } }) }),
    insert: (table: unknown) => ({ values: async (value: Record<string, unknown>) => { writes.push({ table, value }); } }),
    transaction: async (work: (tx: unknown) => Promise<void>) => work(db),
  } as unknown as PowerLoomDb;

  return { db, writes };
}

const REFINEMENT = { id: "RT-39262-001", status: "blocked", data: { dependsOn: ["AT-39262-001"] }, heldBy: ["Waiting for AT-39262-001"] };

describe("releaseDependents (KI-016: a completed research task releases the step waiting on it)", () => {
  it("puts the blocked step back to open without a hold, once nothing else it depends on is open", async () => {
    const { db, writes } = releasingDb([REFINEMENT], []);

    const released = await releaseDependents(db, "AT-39262-001", 6770);

    const item = writes.filter((write) => write.table === localItem).map((write) => write.value);

    assert.deepEqual(released, ["RT-39262-001"]);
    assert.deepEqual(item[0].heldBy, []);
    assert.equal(item[1].status, "open");
    assert.deepEqual(writes.filter((write) => write.table === statusHistory).map((write) => [write.value.fromStatus, write.value.toStatus]), [["blocked", "open"]]);
  });

  it("keeps the step waiting while another item it depends on is still open", async () => {
    const { db, writes } = releasingDb([{ ...REFINEMENT, data: { dependsOn: ["AT-39262-001", "Q-39262-003"] } }], ["Q-39262-003"]);

    assert.deepEqual(await releaseDependents(db, "AT-39262-001", 6770), []);
    assert.equal(writes.length, 0);
  });

  it("releases nothing when no blocked step lists the task", async () => {
    const { db, writes } = releasingDb([], []);

    assert.deepEqual(await releaseDependents(db, "AT-39262-001", undefined), []);
    assert.equal(writes.length, 0);
  });

  it("leaves a task blocked for another reason blocked: a failure, a budget stop or a person's hold", async () => {
    const reasons = ["Failed 3 times; the last error: boom", "Budget exceeded: raise the budget, then Re-run", "Waiting for AT-39262-009"];

    for (const reason of reasons) {
      const { db, writes } = releasingDb([{ ...REFINEMENT, heldBy: [reason] }], []);

      assert.deepEqual(await releaseDependents(db, "AT-39262-001", 6770), [], reason);
      assert.equal(writes.length, 0);
    }
  });
});
