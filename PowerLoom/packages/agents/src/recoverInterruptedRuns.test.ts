import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentRun, localItem, type PowerLoomDb } from "@powerloom/db";
import { recoverInterruptedRuns } from "./recoverInterruptedRuns";

// A run left `running` by a crash or restart would keep an execution "running" for ever (KI-013): the runner closes it at start.
describe("recoverInterruptedRuns", () => {
  it("fails the runs left running and puts their tasks back to open with the reason", async () => {
    const writes: { table: unknown; value: Record<string, unknown> }[] = [];
    const db = {
      update: (table: unknown) => ({ set: (value: Record<string, unknown>) => ({ where: () => {
        writes.push({ table, value });

        return Object.assign(Promise.resolve(undefined), { returning: async () => [{ id: 6769 }] });
      } }) }),
      select: () => ({ from: () => ({ where: async () => [{ id: "RT-1-001" }] }) }),
      insert: () => ({ values: async () => undefined }),
      transaction: async (work: (tx: unknown) => Promise<void>) => work(db),
    } as unknown as PowerLoomDb;

    const released = await recoverInterruptedRuns(db);

    assert.deepEqual(released, ["RT-1-001"]);
    assert.deepEqual(writes.filter((write) => write.table === agentRun).map((write) => [write.value.outcome, typeof write.value.error]), [["failed", "string"]]);
    assert.equal(writes.some((write) => write.table === localItem && write.value.status === "open"), true);
  });
});
