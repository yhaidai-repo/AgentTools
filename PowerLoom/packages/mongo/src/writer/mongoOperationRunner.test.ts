import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClientSession, Db } from "mongodb";
import type { MongoOperation } from "./models/MongoOperation";
import { runOperation } from "./mongoOperationRunner";

function database(calls: string[]): Db {
  const collection = { deleteMany: async () => { calls.push("deleteMany"); return { deletedCount: 1 }; } };

  return { collection: () => collection } as unknown as Db;
}

describe("runOperation", () => {
  it("runs deleteMany only when the operation is deleteMany", async () => {
    const calls: string[] = [];

    const result = await runOperation(database(calls), {} as ClientSession, { op: "deleteMany", collection: "orders", filter: { a: 1 } });

    assert.deepEqual(calls, ["deleteMany"]);
    assert.equal(result.deleted, 1);
  });

  it("refuses an operation it does not know, and deletes nothing", async () => {
    const calls: string[] = [];

    for (const op of ["dropCollection", "eval", undefined, "DELETEMANY"]) {
      await assert.rejects(runOperation(database(calls), {} as ClientSession, { op, collection: "orders", filter: { a: 1 } } as unknown as MongoOperation), /is not an operation this writer runs/);
    }

    assert.deepEqual(calls, []);
  });
});
