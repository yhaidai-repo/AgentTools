import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LocalMongoHostGate } from "../localMongo/LocalMongoHostGate";
import type { MongoSeedCollection } from "./models/MongoSeedCollection";
import type { MongoSeedExecution } from "./models/MongoSeedExecution";
import type { MongoSeedLimits } from "./models/MongoSeedLimits";
import { MongoSeeder } from "./MongoSeeder";
import { SeedBudget } from "./SeedBudget";
import { DEFAULT_SEED_LIMITS, seedRequestProblem } from "./seedProblems";
import { mongoSeedText } from "./seedText";

const LIMITS: MongoSeedLimits = { maxCollections: 3, maxDocuments: 3, maxBytes: 100, maxTimeMs: 1000, batchDocuments: 2 };
const orders: MongoSeedCollection = { collection: "orders" };

function problemOf(collections: MongoSeedCollection[], extra: { sourceDatabase?: string; targetDatabase?: string } = {}, limits = LIMITS): string | null {
  return seedRequestProblem({ sourceDatabase: "dev", targetDatabase: "scratch", collections, ...extra }, limits);
}

describe("SeedBudget", () => {
  it("takes documents until the cap on documents and then says so, for good", () => {
    const budget = new SeedBudget(LIMITS);

    assert.deepEqual([budget.take(10), budget.take(10), budget.take(10)], [null, null, null]);
    assert.equal(budget.take(10), "documents");
    assert.equal(budget.stoppedBy, "documents");
    assert.equal(budget.take(1), "documents");
  });

  it("stops on bytes before the document that would pass the cap", () => {
    const budget = new SeedBudget(LIMITS);

    assert.equal(budget.take(60), null);
    assert.equal(budget.take(41), "bytes");
    assert.equal(budget.stoppedBy, "bytes");
  });

  it("stops on time once the deadline has passed", () => {
    let now = 1000;
    const budget = new SeedBudget(LIMITS, () => now);

    assert.equal(budget.take(1), null);

    now += 1001;

    assert.equal(budget.take(1), "time");
  });

  it("checks the time on its own, so a collection with no documents respects the limit too", () => {
    let now = 1000;
    const budget = new SeedBudget(LIMITS, () => now);

    budget.checkTime();

    assert.equal(budget.stoppedBy, null);

    now += 1001;
    budget.checkTime();

    assert.equal(budget.stoppedBy, "time");
  });

  it("counts only what was committed: a rolled back collection gives its share back", () => {
    const budget = new SeedBudget(LIMITS);

    budget.take(10);
    budget.take(10);
    budget.rollback();

    assert.deepEqual([budget.documents, budget.bytes], [0, 0]);

    budget.take(5);

    assert.deepEqual(budget.commit(), { documents: 1, bytes: 5 });
    assert.deepEqual([budget.documents, budget.bytes], [1, 5]);
  });

  it("judges a whole collection before it is read: it fits only in the room that is left", () => {
    const budget = new SeedBudget(LIMITS);

    budget.take(1);
    budget.commit();

    assert.equal(budget.fits(2), true);
    assert.equal(budget.fits(3), false);
  });
});

describe("a seed request that may run", () => {
  it("is a list of plain collection names, filters and limits", () => {
    assert.equal(problemOf([{ collection: "orders", filter: { status: "open" }, limit: 10, replace: true, copyIndexes: true }, { collection: "lines" }]), null);
  });

  it("is refused for an empty list, too many collections or a collection named twice", () => {
    assert.match(problemOf([]) ?? "", /empty/);
    assert.match(problemOf([orders, { collection: "a" }, { collection: "b" }, { collection: "c" }]) ?? "", /4 collections in one call; at most 3/);
    assert.match(problemOf([orders, orders]) ?? "", /named twice/);
  });

  it("is refused for a target database that is the server's own, and for names that are not names", () => {
    assert.match(problemOf([orders], { targetDatabase: "admin" }) ?? "", /database of the server itself/);
    assert.match(problemOf([orders], { targetDatabase: "a.b" }) ?? "", /database name/);
    assert.match(problemOf([orders], { sourceDatabase: "" }) ?? "", /source database name/);
    assert.match(problemOf([{ collection: "system.users" }]) ?? "", /collection name/);
    assert.match(problemOf([{ collection: "a$b" }]) ?? "", /collection name/);
  });

  it("is refused for a limit that is not a whole number of at least 1", () => {
    for (const limit of [0, -1, 1.5, Number.NaN]) {
      assert.match(problemOf([{ collection: "orders", limit }]) ?? "", /limit of collection 1 \(orders\)/, String(limit));
    }
  });

  it("is refused for a filter that runs server-side JavaScript, however deep, as the read guard refuses it", () => {
    assert.match(problemOf([{ collection: "orders", filter: { $where: "this.a == 1" } }]) ?? "", /\$where can't be used in a filter/);
    assert.match(problemOf([{ collection: "orders", filter: { $and: [{ $expr: { $function: { body: "x" } } }] } }]) ?? "", /\$function/);
  });

  it("has caps of its own that are sane by default", () => {
    assert.ok(DEFAULT_SEED_LIMITS.maxDocuments > 0 && DEFAULT_SEED_LIMITS.maxBytes > 0 && DEFAULT_SEED_LIMITS.maxTimeMs > 0);
  });
});

describe("MongoSeeder refuses before it connects", () => {
  const seeder = new MongoSeeder(new LocalMongoHostGate(undefined, async () => ["127.0.0.1"]), LIMITS);
  const request = { sourceDatabase: "dev", targetDatabase: "scratch", collections: [orders] };

  it("a target that is not on this PC, whatever the source", async () => {
    const answer = await seeder.seed("mongodb://reader:pw@dev.example.com:27017/", "mongodb://reader:pw@db.example.com:27017/", request);

    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /"db\.example\.com" isn't/);
  });

  it("a target that is a list, a mongodb+srv string or not a Mongo string", async () => {
    for (const target of ["mongodb://localhost,evil.example.com", "mongodb+srv://cluster.example.com", "Server=localhost"]) {
      const answer = await seeder.seed("mongodb://dev.example.com/", target, request);

      assert.equal(!answer.ok && answer.refused, true, target);
    }
  });

  it("a request a guard refuses, with the reason", async () => {
    const answer = await seeder.seed("mongodb://dev.example.com/", "mongodb://127.0.0.1:1/", { ...request, collections: [{ collection: "orders", filter: { $where: "1" } }] });

    assert.equal(!answer.ok && answer.refused, true);
    assert.match(!answer.ok ? answer.message : "", /\$where/);
  });
});

describe("mongoSeedText", () => {
  const base = { sourceDatabase: "dev", targetDatabase: "scratch", dryRun: false };

  it("lists each collection with its documents and size, then says what was copied", () => {
    const execution: MongoSeedExecution = { ...base, collections: [{ collection: "orders", status: "copied", documents: 12, bytes: 2048, replaced: 3, indexes: 2 }, { collection: "lines", status: "copied", documents: 40, bytes: 3 * 1024 * 1024 }] };

    assert.equal(mongoSeedText(execution), ["1. orders: copied 12 documents, 2 KB; 3 existing documents were removed first; 2 indexes", "2. lines: copied 40 documents, 3.0 MB", "Copied 52 documents dev to scratch."].join("\n"));
  });

  it("says a dry run wrote nothing, and a stop says that no collection is half written", () => {
    const dry: MongoSeedExecution = { ...base, dryRun: true, collections: [{ collection: "orders", status: "would copy", documents: 5, bytes: 100, replaced: 2 }] };
    const stopped: MongoSeedExecution = { ...base, stoppedBy: "bytes", collections: [{ collection: "orders", status: "copied", documents: 5, bytes: 100 }, { collection: "lines", status: "stopped", documents: 0, bytes: 0, stoppedBy: "bytes", note: "Stopped by the cap on bytes before the end of this collection; nothing of it was written." }, { collection: "x", status: "skipped", documents: 0, bytes: 0, note: "not started" }] };

    assert.match(mongoSeedText(dry), /2 existing documents would be removed first/);
    assert.match(mongoSeedText(dry), /Dry run: nothing was written to scratch; 5 documents would be copied dev to scratch\./);
    assert.match(mongoSeedText(stopped), /lines: stopped; Stopped by the cap on bytes/);
    assert.match(mongoSeedText(stopped), /Stopped early \(bytes\): .* none was left half written\. 5 documents copied/);
  });
});
