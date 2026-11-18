import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { after, before, describe, it } from "node:test";
import { BSON, Decimal128, Double, Int32, Long, MongoClient, ObjectId, type Document } from "mongodb";
import { LocalMongoHostGate } from "../localMongo/LocalMongoHostGate";
import type { MongoSeedExecution } from "./models/MongoSeedExecution";
import type { MongoSeedLimits } from "./models/MongoSeedLimits";
import { MongoSeeder } from "./MongoSeeder";
import { DEFAULT_SEED_LIMITS } from "./seedProblems";

// The seeder between two real servers (opt-in: MONGO_WRITER_DOCKER_IT=1): throwaway containers mltest-seed-source (standalone,
// the "dev" side, only read) and mltest-seed-target (a replica set, the Local Mongo side), on loopback ports chosen by Docker,
// removed at the end. It proves the copy keeps BSON types, filter and limit, replace, indexes, the dry run, and that a cap, the time
// limit or an error stops a copy without leaving half a collection.
const enabled = process.env.MONGO_WRITER_DOCKER_IT === "1";
const SOURCE = "mltest-seed-source";
const TARGET = "mltest-seed-target";
const IMAGE = process.env.MONGO_LOCAL_IT_IMAGE || "mongo:7";

function docker(...args: string[]): string {
  return execFileSync("docker", args, { encoding: "utf8" }).trim();
}

function removeContainers(): void {
  for (const name of [SOURCE, TARGET]) {
    execFileSync("docker", ["rm", "-f", name], { stdio: "ignore" });
  }
}

function start(name: string, ...mongod: string[]): string {
  docker("run", "-d", "--name", name, "--label", "powerloom.it=mongo-seeder", "-p", "127.0.0.1::27017", IMAGE, ...mongod);

  return `mongodb://127.0.0.1:${docker("port", name, "27017/tcp").split("\n")[0].split(":").pop()}/`;
}

describe("MongoSeeder between two real servers", { skip: !enabled, timeout: 300_000 }, () => {
  let sourceUrl = "";
  let targetUrl = "";
  let source: MongoClient;
  let target: MongoClient;

  const seeder = (limits: Partial<MongoSeedLimits> = {}) => new MongoSeeder(new LocalMongoHostGate(), { ...DEFAULT_SEED_LIMITS, ...limits });
  const targetCount = (collection: string, filter: Document = {}) => target.db("scratch").collection(collection).countDocuments(filter);
  const run = async (collections: Parameters<MongoSeeder["seed"]>[2]["collections"], options: { dryRun?: boolean; limits?: Partial<MongoSeedLimits> } = {}): Promise<MongoSeedExecution> => {
    const answer = await seeder(options.limits).seed(sourceUrl, `${targetUrl}?directConnection=true`, { sourceDatabase: "dev", targetDatabase: "scratch", collections, dryRun: options.dryRun });

    assert.ok(answer.ok, answer.ok ? "" : answer.message);

    return answer.execution;
  };

  before(async () => {
    removeContainers();
    sourceUrl = start(SOURCE);
    targetUrl = start(TARGET, "--replSet", "rs0", "--bind_ip_all");
    await waitFor(SOURCE, "db.adminCommand({ ping: 1 }).ok");
    await waitFor(TARGET, "db.adminCommand({ ping: 1 }).ok");
    docker("exec", TARGET, "mongosh", "--quiet", "--eval", 'try { rs.status() } catch (e) { rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "localhost:27017" }] }) }');
    await waitFor(TARGET, 'db.hello().isWritablePrimary ? "ok" : ""');
    source = new MongoClient(sourceUrl);
    target = new MongoClient(`${targetUrl}?directConnection=true`, { serverSelectionTimeoutMS: 30_000 });
    await Promise.all([source.connect(), target.connect()]);
    await seedSource();
  });

  after(async () => {
    await Promise.all([source?.close().catch(() => undefined), target?.close().catch(() => undefined)]);
    removeContainers();
  });

  async function seedSource(): Promise<void> {
    const dev = source.db("dev");
    const rows = (name: string) => dev.collection<Document & { _id: string | number }>(name);

    await dev.collection("types").insertMany([
      { _id: 1, i: new Int32(7), l: Long.fromNumber(5), d: new Double(2), dec: Decimal128.fromString("2"), bin: new BSON.Binary(Buffer.from([9])), at: new Date(5), oid: new ObjectId("65f0c0ffee0c0ffee0c0ffee"), s: "x", b: true, big: Long.fromString("9007199254740993"), frac: new Double(2.5), nested: { l: Long.fromNumber(1), d: new Double(3), list: [new Double(4), Long.fromNumber(6), new Int32(8)] } },
    ] as unknown as Document[]);
    await dev.collection("typed").insertMany([
      { _id: new ObjectId("65f0c0ffee0c0ffee0c0ffee"), at: new Date("2026-01-02T03:04:05.678Z"), price: Decimal128.fromString("12.3456789012345678901234567890123"), big: Long.fromString("9007199254740993"), blob: new BSON.Binary(Buffer.from([1, 2, 3, 255])), nested: { list: [1, "two", { three: new Date(0) }], nothing: null } },
      { _id: new ObjectId("65f0c0ffee0c0ffee0c0ffef"), at: new Date("2000-01-01T00:00:00Z"), price: Decimal128.fromString("0.1"), big: Long.fromNumber(1), blob: new BSON.Binary(Buffer.alloc(0)), nested: {} },
    ]);
    await rows("orders").insertMany(Array.from({ length: 10 }, (_, index) => ({ _id: `o-${index}`, status: index < 6 ? "open" : "closed", n: index })));
    await rows("lines").insertMany(Array.from({ length: 5 }, (_, index) => ({ _id: `l-${index}`, order: `o-${index}` })));
    await rows("big").insertMany(Array.from({ length: 200 }, (_, index) => ({ _id: `b-${index}`, pad: "x".repeat(2000) })));
    await rows("indexed").insertMany([{ _id: 1, email: "a@example.com", at: new Date() }, { _id: 2, email: "b@example.com", at: new Date() }]);
    await rows("indexed").createIndex({ email: 1 }, { name: "email_unique", unique: true });
    await rows("indexed").createIndex({ at: 1 }, { name: "ttl_at", expireAfterSeconds: 3600 });
  }

  it("copies documents with their BSON types intact: ObjectId, dates, decimals, longs, binary, nesting", async () => {
    const result = await run([{ collection: "typed" }]);

    assert.equal(result.collections[0].status, "copied");
    assert.equal(result.collections[0].documents, 2);
    assert.ok(result.collections[0].bytes > 0);

    const from = await source.db("dev").collection("typed").find({}, { sort: { _id: 1 } }).toArray();
    const to = await target.db("scratch").collection("typed").find({}, { sort: { _id: 1 } }).toArray();

    assert.deepEqual(to.map((document) => Buffer.from(BSON.serialize(document)).toString("hex")), from.map((document) => Buffer.from(BSON.serialize(document)).toString("hex")));
    assert.ok(to[0]._id instanceof ObjectId && to[0].at instanceof Date && to[0].price instanceof Decimal128);
    assert.equal(to[0].price.toString(), "12.3456789012345678901234567890123");
    assert.equal(String(to[0].big), "9007199254740993");
  });

  it("keeps the BSON type of every value, not only its content: Int32, Long and whole-number Double stay what they were", async () => {
    await run([{ collection: "types" }]);

    const typesOf = (client: MongoClient, database: string) => client.db(database).collection("types").aggregate([{ $project: { _id: 0, i: { $type: "$i" }, l: { $type: "$l" }, d: { $type: "$d" }, dec: { $type: "$dec" }, bin: { $type: "$bin" }, at: { $type: "$at" }, oid: { $type: "$oid" }, s: { $type: "$s" }, b: { $type: "$b" }, big: { $type: "$big" }, frac: { $type: "$frac" }, nl: { $type: "$nested.l" }, nd: { $type: "$nested.d" }, list: { $map: { input: "$nested.list", as: "x", in: { $type: "$$x" } } } } }]).toArray();
    const fromSource = await typesOf(source, "dev");
    const fromTarget = await typesOf(target, "scratch");

    assert.deepEqual(fromSource, [{ i: "int", l: "long", d: "double", dec: "decimal", bin: "binData", at: "date", oid: "objectId", s: "string", b: "bool", big: "long", frac: "double", nl: "long", nd: "double", list: ["double", "long", "int"] }]);
    assert.deepEqual(fromTarget, fromSource);
  });

  it("leaves a target collection alone when replace is asked and the source returns nothing, and says so, in a dry run too", async () => {
    await run([{ collection: "orders", replace: true }]);

    const before = await targetCount("orders");
    const emptyFilter = await run([{ collection: "orders", filter: { status: "no such status" }, replace: true }]);
    const typo = await run([{ collection: "ordres", replace: true }, { collection: "lines" }], { dryRun: true });

    assert.equal(emptyFilter.collections[0].status, "skipped");
    assert.match(emptyFilter.collections[0].note ?? "", /source returned 0 documents; nothing replaced/);
    assert.equal(emptyFilter.stoppedBy, undefined);
    assert.equal(await targetCount("orders"), before);
    assert.deepEqual(typo.collections.map((entry) => entry.status), ["skipped", "would copy"]);
    assert.match(typo.collections[0].note ?? "", /source returned 0 documents; nothing replaced/);
    assert.equal(await targetCount("orders"), before);
  });

  it("copies only what the filter matches, at most the limit, and leaves every other collection alone", async () => {
    await target.db("scratch").collection("orders").deleteMany({});
    await target.db("scratch").collection<Document & { _id: string }>("keep").insertOne({ _id: "keep-1", value: "mine" });

    const result = await run([{ collection: "orders", filter: { status: "open" }, limit: 4 }]);

    assert.deepEqual([result.collections[0].documents, await targetCount("orders"), await targetCount("orders", { status: "closed" })], [4, 4, 0]);
    assert.equal(await targetCount("lines"), 0);
    assert.deepEqual(await target.db("scratch").collection("keep").find({}).toArray(), [{ _id: "keep-1", value: "mine" }]);
  });

  it("answers a dry run with the counts and the documents a replace would remove, and writes nothing", async () => {
    const before = await targetCount("orders");
    const result = await run([{ collection: "orders", replace: true }, { collection: "lines" }], { dryRun: true });

    assert.equal(result.dryRun, true);
    assert.deepEqual(result.collections.map((entry) => [entry.status, entry.documents, entry.replaced]), [["would copy", 10, before], ["would copy", 5, undefined]]);
    assert.equal(await targetCount("orders"), before);
    assert.equal(await targetCount("lines"), 0);
    assert.equal((await target.db("scratch").listCollections({ name: "lines" }).toArray()).length, 0);
  });

  it("refuses to add documents that already exist and leaves that collection as it was, then replaces it when asked", async () => {
    const before = await targetCount("orders");
    const clash = await run([{ collection: "orders", filter: { status: "open" } }, { collection: "lines" }]);

    assert.equal(clash.collections[0].status, "failed");
    assert.match(clash.collections[0].note ?? "", /duplicate key/i);
    assert.equal(clash.collections[1].status, "skipped");
    assert.equal(clash.stoppedBy, "error");
    assert.equal(await targetCount("orders"), before);
    assert.equal(await targetCount("lines"), 0);

    const replaced = await run([{ collection: "orders", replace: true }]);

    assert.equal(replaced.collections[0].replaced, before);
    assert.equal(await targetCount("orders"), 10);
  });

  it("copies the indexes of a collection when asked, and says how many", async () => {
    const result = await run([{ collection: "indexed", copyIndexes: true }]);
    const indexes = await target.db("scratch").collection("indexed").indexes();
    const byName = Object.fromEntries(indexes.map((index) => [index.name, index]));

    assert.equal(result.collections[0].indexes, 2);
    assert.equal(byName.email_unique.unique, true);
    assert.equal(byName.ttl_at.expireAfterSeconds, 3600);
  });

  it("stops on the byte cap with no half-written collection: what came before is kept, the rest is not started", async () => {
    await target.db("scratch").collection("big").deleteMany({});

    const result = await run([{ collection: "lines", replace: true }, { collection: "big" }, { collection: "typed", replace: true }], { limits: { maxBytes: 20_000 } });

    assert.deepEqual(result.collections.map((entry) => entry.status), ["copied", "stopped", "skipped"]);
    assert.equal(result.stoppedBy, "bytes");
    assert.equal(result.collections[1].documents, 0);
    assert.equal(await targetCount("lines"), 5);
    assert.equal(await targetCount("big"), 0);
  });

  it("does not start a collection that cannot fit the cap on documents", async () => {
    const result = await run([{ collection: "orders", replace: true }, { collection: "big" }], { limits: { maxDocuments: 50 } });

    assert.deepEqual(result.collections.map((entry) => entry.status), ["copied", "skipped"]);
    assert.equal(result.stoppedBy, "documents");
    assert.match(result.collections[1].note ?? "", /200 documents would pass the cap of 50/);
    assert.equal(await targetCount("big"), 0);
  });

  it("rolls the collection back when the time limit passes, writing none of it", async () => {
    const result = await run([{ collection: "big" }], { limits: { maxTimeMs: 1, batchDocuments: 10 } });

    assert.equal(result.stoppedBy, "time");
    assert.equal(result.collections[0].status, "stopped");
    assert.equal(await targetCount("big"), 0);
  });

  it("copies a collection that has a limit in the middle of a larger one without touching the rest of the source", async () => {
    const result = await run([{ collection: "big", limit: 25 }]);
    const sourceCount = await source.db("dev").collection("big").countDocuments();

    assert.equal(result.collections[0].documents, 25);
    assert.equal(await targetCount("big"), 25);
    assert.equal(sourceCount, 200);
  });

  it("refuses a filter with server-side JavaScript and a target that is not on this PC, reading and writing nothing", async () => {
    const guarded = await seeder().seed(sourceUrl, `${targetUrl}?directConnection=true`, { sourceDatabase: "dev", targetDatabase: "scratch", collections: [{ collection: "orders", filter: { $where: "1" } }] });
    const remote = await seeder().seed(sourceUrl, "mongodb://reader:pw@db.example.com:27017/", { sourceDatabase: "dev", targetDatabase: "scratch", collections: [{ collection: "orders" }] });

    assert.equal(!guarded.ok && guarded.refused, true);
    assert.equal(!remote.ok && remote.refused, true);
  });
});

async function waitFor(name: string, expression: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (answers(name, expression)) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error(`${name} did not become ready`);
}

function answers(name: string, expression: string): boolean {
  try {
    return docker("exec", name, "mongosh", "--quiet", "--eval", expression) !== "";
  } catch {
    return false;
  }
}
