import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, describe, it } from "node:test";
import { MongoClient, type Document } from "mongodb";
import { LocalMongoHostGate } from "../localMongo/LocalMongoHostGate";
import type { MongoOperation } from "./models/MongoOperation";
import { MongoWriter } from "./MongoWriter";

// The writer against a real replica set (opt-in: MONGO_WRITER_DOCKER_IT=1): a throwaway mongo container (name mltest-writer,
// loopback port chosen by Docker, no login, removed at the end) proves what mongo_write promises: the operations commit
// together, a dry run rolls back for real, a failure mid-list leaves nothing, and what the guards refuse never reaches the server.
const enabled = process.env.MONGO_WRITER_DOCKER_IT === "1";
const NAME = "mltest-writer";
const IMAGE = process.env.MONGO_LOCAL_IT_IMAGE || "mongo:7";
const DATABASE = "shop";

function docker(...args: string[]): string {
  return execFileSync("docker", args, { encoding: "utf8" }).trim();
}

describe("MongoWriter on a real replica set", { skip: !enabled, timeout: 180_000 }, () => {
  const writer = new MongoWriter(new LocalMongoHostGate());
  let url = "";
  let client: MongoClient;

  const count = (collection: string, filter: Document = {}) => client.db(DATABASE).collection(collection).countDocuments(filter);

  before(async () => {
    removeContainer();
    docker("run", "-d", "--name", NAME, "--label", "powerloom.it=mongo-writer", "-p", "127.0.0.1::27017", IMAGE, "--replSet", "rs0", "--bind_ip_all");

    const port = docker("port", NAME, "27017/tcp").split("\n")[0].split(":").pop();

    url = `mongodb://127.0.0.1:${port}/?directConnection=true`;
    await waitFor(() => docker("exec", NAME, "mongosh", "--quiet", "--eval", "db.adminCommand({ ping: 1 }).ok"));
    docker("exec", NAME, "mongosh", "--quiet", "--eval", 'try { rs.status() } catch (e) { rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "localhost:27017" }] }) }');
    await waitFor(() => (docker("exec", NAME, "mongosh", "--quiet", "--eval", "db.hello().isWritablePrimary") === "true" ? "ok" : ""));
    client = new MongoClient(url, { serverSelectionTimeoutMS: 30_000 });
    await client.connect();
  });

  after(async () => {
    await client?.close().catch(() => undefined);
    removeContainer();
  });

  it("commits every operation together and reports each one's counts and the ids it inserted", async () => {
    const answer = await writer.execute(url, [
      { op: "insertMany", collection: "orders", documents: [{ _id: "o-1", status: "open" }, { _id: "o-2", status: "open" }, { _id: "o-3", status: "open" }] },
      { op: "insertMany", collection: "lines", documents: [{ order: "o-1", sku: "a" }, { order: "o-2", sku: "b" }] },
      { op: "updateMany", collection: "orders", filter: { status: "open" }, update: { $set: { status: "paid" } } },
      { op: "replaceOne", collection: "orders", filter: { _id: "o-3" }, replacement: { status: "replaced" } },
      { op: "deleteMany", collection: "lines", filter: { order: "o-2" } },
    ], { database: DATABASE });

    assert.ok(answer.ok, answer.ok ? "" : answer.message);
    assert.equal(answer.execution.committed, true);
    assert.deepEqual(answer.execution.operations.map((result) => [result.op, result.inserted, result.matched, result.modified, result.deleted]), [["insertMany", 3, undefined, undefined, undefined], ["insertMany", 2, undefined, undefined, undefined], ["updateMany", undefined, 3, 3, undefined], ["replaceOne", undefined, 1, 1, undefined], ["deleteMany", undefined, undefined, undefined, 1]]);
    assert.deepEqual(answer.execution.operations[0].insertedIds, ["o-1", "o-2", "o-3"]);
    assert.equal(await count("orders", { status: "paid" }), 2);
    assert.equal(await count("orders", { status: "replaced" }), 1);
    assert.equal(await count("lines"), 1);
  });

  it("rolls a dry run back for real: the same counts are reported and nothing is left", async () => {
    const answer = await writer.execute(url, [
      { op: "insertMany", collection: "orders", documents: [{ _id: "dry-1", status: "dry" }] },
      { op: "updateMany", collection: "orders", filter: { status: "paid" }, update: { $set: { status: "dry" } } },
      { op: "deleteMany", collection: "lines", filter: { sku: "a" } },
    ], { database: DATABASE, dryRun: true });

    assert.ok(answer.ok, answer.ok ? "" : answer.message);
    assert.equal(answer.execution.committed, false);
    assert.deepEqual(answer.execution.operations.map((result) => [result.inserted, result.modified, result.deleted]), [[1, undefined, undefined], [undefined, 2, undefined], [undefined, undefined, 1]]);
    assert.equal(await count("orders", { _id: "dry-1" }), 0);
    assert.equal(await count("orders", { status: "paid" }), 2);
    assert.equal(await count("lines", { sku: "a" }), 1);
  });

  it("leaves nothing when an operation fails mid-list, and says why", async () => {
    const answer = await writer.execute(url, [
      { op: "insertMany", collection: "orders", documents: [{ _id: "fail-1", status: "x" }] },
      { op: "updateMany", collection: "orders", filter: { status: "paid" }, update: { $set: { status: "half" } } },
      { op: "insertMany", collection: "orders", documents: [{ _id: "o-1", status: "duplicate" }] },
    ], { database: DATABASE });

    assert.equal(answer.ok, false);
    assert.match(!answer.ok ? answer.message : "", /duplicate key.*Nothing was changed/is);
    assert.equal(await count("orders", { _id: "fail-1" }), 0);
    assert.equal(await count("orders", { status: "half" }), 0);
    assert.equal(await count("orders", { status: "paid" }), 2);
  });

  it("refuses an empty filter and server-side JavaScript without touching the server", async () => {
    const before = await count("orders");
    const refusals = [
      { op: "deleteMany", collection: "orders", filter: {} },
      { op: "updateMany", collection: "orders", filter: {}, update: { $set: { a: 1 } } },
      { op: "deleteMany", collection: "orders", filter: { $where: "this.status == 'paid'" } },
      { op: "updateMany", collection: "orders", filter: { status: "paid" }, update: { $set: { a: { $function: { body: "function() { return 1 }", args: [], lang: "js" } } } } },
      { op: "deleteMany", collection: "system.users", filter: { user: "x" } },
    ] as MongoOperation[];

    for (const operation of refusals) {
      const answer = await writer.execute(url, [operation], { database: DATABASE });

      assert.equal(!answer.ok && answer.refused, true, JSON.stringify(operation));
    }

    assert.equal(await count("orders"), before);
  });

  it("rolls back a call whose filters reach more documents than the cap, whatever they did", async () => {
    const capped = new MongoWriter(new LocalMongoHostGate(), { maxOperations: 20, maxDocuments: 1 });
    const answer = await capped.execute(url, [{ op: "updateMany", collection: "orders", filter: { status: "paid" }, update: { $set: { status: "capped" } } }], { database: DATABASE });

    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /reach 2 documents; at most 1/);
    assert.equal(await count("orders", { status: "capped" }), 0);
    assert.equal(await count("orders", { status: "paid" }), 2);
  });

  it("reads Extended JSON: an ObjectId in a filter and a date in a document", async () => {
    const inserted = await writer.execute(url, [{ op: "insertMany", collection: "events", documents: [{ at: { $date: "2026-01-02T03:04:05Z" }, kind: "a" }] }], { database: DATABASE });

    assert.ok(inserted.ok, inserted.ok ? "" : inserted.message);

    const id = inserted.execution.operations[0].insertedIds![0];
    const stored = await client.db(DATABASE).collection("events").findOne({ kind: "a" });
    const removed = await writer.execute(url, [{ op: "deleteMany", collection: "events", filter: { _id: { $oid: id } } }], { database: DATABASE });

    assert.ok(stored?.at instanceof Date);
    assert.ok(removed.ok && removed.execution.operations[0].deleted === 1);
  });

  it("says plainly that a standalone server can't run it, and changes nothing there", async () => {
    const standalone = "mltest-writer-standalone";

    execFileSync("docker", ["rm", "-f", standalone], { stdio: "ignore" });
    docker("run", "-d", "--name", standalone, "--label", "powerloom.it=mongo-writer", "-p", "127.0.0.1::27017", IMAGE);

    try {
      const port = docker("port", standalone, "27017/tcp").split("\n")[0].split(":").pop();

      await waitFor(() => docker("exec", standalone, "mongosh", "--quiet", "--eval", "db.adminCommand({ ping: 1 }).ok"));

      const answer = await writer.execute(`mongodb://127.0.0.1:${port}/`, [{ op: "insertMany", collection: "orders", documents: [{ a: 1 }] }], { database: DATABASE });
      const plain = new MongoClient(`mongodb://127.0.0.1:${port}/`);

      assert.equal(answer.ok, false);
      assert.match(!answer.ok ? answer.message : "", /needs a server that is a replica set.*one-node replica set/s);
      assert.equal(await plain.db(DATABASE).collection("orders").countDocuments(), 0);
      await plain.close();
    } finally {
      execFileSync("docker", ["rm", "-f", standalone], { stdio: "ignore" });
    }
  });

  it("answers a server that is not there as a failure, not a throw", async () => {
    const lost = await writer.execute("mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=1500", [{ op: "insertMany", collection: "orders", documents: [{ a: 1 }] }], { database: DATABASE });

    assert.equal(lost.ok, false);
  });
});

function removeContainer(): void {
  try {
    execFileSync("docker", ["rm", "-f", NAME], { stdio: "ignore" });
  } catch {
    // none left by an earlier run
  }
}

async function waitFor(probe: () => string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (tries(probe)) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error("the throwaway Mongo did not become ready");
}

function tries(probe: () => string): boolean {
  try {
    return probe() !== "";
  } catch {
    return false;
  }
}
