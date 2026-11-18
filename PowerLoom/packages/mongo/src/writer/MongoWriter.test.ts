import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LocalMongoHostGate } from "../localMongo/LocalMongoHostGate";
import type { MongoOperation } from "./models/MongoOperation";
import { mongoExecutionText } from "./mongoExecutionText";
import { MongoWriter } from "./MongoWriter";

const insert: MongoOperation = { op: "insertMany", collection: "orders", documents: [{ status: "open" }] };

// A host that resolves to loopback, so only the guards under test decide; nothing here reaches a server.
const writer = new MongoWriter(new LocalMongoHostGate(undefined, async () => ["127.0.0.1"]));

describe("MongoWriter refuses before it connects", () => {
  it("a connection string whose host is not on this PC, whatever the operations", async () => {
    const answer = await writer.execute("mongodb://reader:pw@db.example.com:27017/", [insert], { database: "app" });

    assert.equal(answer.ok, false);
    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /"db\.example\.com" isn't one/);
  });

  it("a string that is not a Mongo string, a seed list and mongodb+srv", async () => {
    for (const text of ["Server=localhost;Database=x", "mongodb://localhost,evil.example.com", "mongodb+srv://cluster.example.com"]) {
      const answer = await writer.execute(text, [insert], { database: "app" });

      assert.equal(!answer.ok && answer.refused, true, text);
    }
  });

  it("a name that resolves elsewhere than loopback", async () => {
    const strange = new MongoWriter(new LocalMongoHostGate(undefined, async () => ["10.0.0.9"]));
    const answer = await strange.execute("mongodb://localhost:27018/", [insert], { database: "app" });

    assert.match(!answer.ok ? answer.message : "", /doesn't resolve to this PC's loopback/);
  });

  it("an operation a guard refuses, with the reason and without sending anything", async () => {
    const answer = await writer.execute("mongodb://127.0.0.1:1/", [{ op: "deleteMany", collection: "orders", filter: {} }], { database: "app" });

    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /empty filter/);
  });

  it("operations that are not valid Extended JSON", async () => {
    const answer = await writer.execute("mongodb://127.0.0.1:1/", [{ op: "deleteMany", collection: "orders", filter: { _id: { $oid: "not an id" } } }], { database: "app" });

    assert.match(!answer.ok ? answer.message : "", /not valid Extended JSON/);
  });

  it("a call over its own caps", async () => {
    const small = new MongoWriter(new LocalMongoHostGate(undefined, async () => ["127.0.0.1"]), { maxOperations: 1, maxDocuments: 1 });
    const answer = await small.execute("mongodb://127.0.0.1:1/", [insert, insert], { database: "app" });

    assert.match(!answer.ok ? answer.message : "", /2 operations in one call; at most 1/);
  });
});

describe("mongoExecutionText", () => {
  it("lists each operation's counts and ids, then says whether it was kept", () => {
    const text = mongoExecutionText({ database: "app", committed: false, operations: [{ op: "insertMany", collection: "orders", inserted: 2, insertedIds: ["a", "b"] }, { op: "updateMany", collection: "orders", matched: 3, modified: 2 }, { op: "deleteMany", collection: "lines", deleted: 5 }] });

    assert.equal(text, ["1. insertMany on orders: 2 inserted (ids a, b)", "2. updateMany on orders: 3 matched, 2 modified", "3. deleteMany on lines: 5 deleted", "Dry run: rolled back, nothing was changed in app."].join("\n"));
  });

  it("says Committed for a kept run and cuts a long id list", () => {
    const ids = Array.from({ length: 30 }, (_, index) => `id${index}`);
    const text = mongoExecutionText({ database: "app", committed: true, operations: [{ op: "insertMany", collection: "orders", inserted: 30, insertedIds: ids }] });

    assert.match(text, /\(ids id0, .*id19, … 10 more\)/);
    assert.match(text, /Committed in app\.$/);
  });
});
