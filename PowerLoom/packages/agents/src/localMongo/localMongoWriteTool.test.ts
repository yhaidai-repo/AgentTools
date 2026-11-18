import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { LocalMongoConnectionSettings } from "@powerloom/core";
import { LocalMongoHostGate, MongoWriter, type MongoOperation, type MongoWriteAnswer } from "@powerloom/mongo";
import type { DataAccessLog } from "../DataAccessLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import { LOCAL_MONGO_INTEGRATION } from "./localMongoIntegration";
import { createLocalMongoWriteTools } from "./localMongoWriteTool";

const context = { vault: "work", agentId: "tester", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
const CONTAINER = { name: "powerloom-mongo-work-dev", address: "172.18.0.5" };

const dev: LocalMongoConnectionSettings = { name: "dev", server: "powerloom-mongo-work-dev:27017", database: "", connectionString: "mongodb://powerloom:pw@powerloom-mongo-work-dev:27017/?authSource=admin", enabled: true };
const edited: LocalMongoConnectionSettings = { name: "edited", server: "db.example.com:27017", database: "", connectionString: "mongodb://reader:pw@db.example.com:27017/", enabled: true };

const granted = { capabilities: { webAccess: false, integrations: { [LOCAL_MONGO_INTEGRATION]: true } } } as unknown as AgentDefinition;
const notGranted = { capabilities: { webAccess: false, integrations: {} } } as unknown as AgentDefinition;

interface Call {
  connectionString: string;
  operations: MongoOperation[];
  options: { database: string; dryRun?: boolean };
}

function depsWith(connections: LocalMongoConnectionSettings[], answer: MongoWriteAnswer, calls: Call[]): { deps: AgentDeps; entries: DataAccessEntry[] } {
  const entries: DataAccessEntry[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const outside = { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } };
  const writer = { execute: async (connectionString: string, operations: MongoOperation[], options: Call["options"]) => { calls.push({ connectionString, operations, options }); return answer; } };

  return { deps: { outside, localMongo: { reader: {}, writer, gate: {}, connections } } as unknown as AgentDeps, entries };
}

const ok: MongoWriteAnswer = { ok: true, execution: { database: "app", committed: false, operations: [{ op: "insertMany", collection: "orders", inserted: 2, insertedIds: ["a", "b"] }, { op: "deleteMany", collection: "orders", deleted: 3 }] } };

describe("mongo_write", () => {
  it("is offered only to an agent with the localMongo grant, while the vault has a usable local connection", () => {
    const { deps } = depsWith([dev], ok, []);

    assert.deepEqual(createLocalMongoWriteTools(deps, notGranted, context), []);
    assert.deepEqual(createLocalMongoWriteTools(depsWith([], ok, []).deps, granted, context), []);
    assert.deepEqual(createLocalMongoWriteTools({ ...deps, localMongo: null } as AgentDeps, granted, context), []);
    assert.deepEqual(createLocalMongoWriteTools(deps, granted, context).map((tool) => tool.name), ["mongo_write"]);
  });

  it("is a destructive tool that tells a chat to dry-run first and ask", () => {
    const tool = createLocalMongoWriteTools(depsWith([dev], ok, []).deps, granted, context)[0];

    assert.equal(tool.annotations?.destructive, true);
    assert.match(tool.description, /dryRun first/);
    assert.match(tool.description, /ask for their go-ahead before the real run/);
  });

  it("hands the connection's saved string, the database, the operations and the dry run to the writer, and answers with the counts", async () => {
    const calls: Call[] = [];
    const tool = createLocalMongoWriteTools(depsWith([dev], ok, calls).deps, granted, context)[0];
    const operations = [{ op: "insertMany", collection: "orders", documents: [{ status: "open" }, { status: "open" }] }, { op: "deleteMany", collection: "orders", filter: { status: "old" } }];

    const answer = await tool.handler({ connection: "dev", database: "app", operations, dryRun: true });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].connectionString, dev.connectionString);
    assert.deepEqual(calls[0].options, { database: "app", dryRun: true });
    assert.deepEqual(calls[0].operations, operations);
    assert.match(answer.text, /1\. insertMany on orders: 2 inserted \(ids a, b\)/);
    assert.match(answer.text, /Dry run: rolled back/);
  });

  it("logs the call with the filters and the counts and never the documents or the values of an update", async () => {
    const { deps, entries } = depsWith([dev], ok, []);
    const tool = createLocalMongoWriteTools(deps, granted, context)[0];
    const operations = [
      { op: "insertMany", collection: "orders", documents: [{ patient: "Jane Roe", ssn: "000-00-0000" }] },
      { op: "updateMany", collection: "orders", filter: { status: "open" }, update: { $set: { diagnosis: "secret-value" } } },
      { op: "replaceOne", collection: "orders", filter: { _id: "o-1" }, replacement: { patient: "John Doe" } },
      { op: "deleteMany", collection: "orders", filter: { status: "old" } },
    ];

    await tool.handler({ connection: "dev", database: "app", operations, dryRun: true });

    const entry = entries[0];
    const logged = JSON.stringify(entry);

    assert.equal(entry.kind, "mongo");
    assert.equal(entry.resource, "dev");
    assert.equal(entry.target, "powerloom-mongo-work-dev:27017/app");
    assert.equal(entry.outcome, "ok");
    assert.match(entry.request, /^\[dry run\] app: insertMany orders \(1 documents\); updateMany orders filter \{"status":"\?"\} \$set \[diagnosis\]; replaceOne orders filter \{"_id":"\?"\}; deleteMany orders filter \{"status":"\?"\}$/);

    for (const secret of ["Jane Roe", "000-00-0000", "secret-value", "John Doe"]) {
      assert.equal(logged.includes(secret), false, secret);
    }
  });

  it("logs a filter by its fields and operators only: no value a filter compares with, and a bounded line", async () => {
    const { deps, entries } = depsWith([dev], ok, []);
    const tool = createLocalMongoWriteTools(deps, granted, context)[0];
    const filter = { email: "jane.roe@example.com", ssn: { $in: ["000-00-0000", "111-11-1111"] }, $or: [{ name: "Jane Roe" }, { dob: { $gte: { $date: "1980-01-01T00:00:00Z" } } }] };
    const many = Array.from({ length: 40 }, (_, index) => ({ op: "deleteMany", collection: `orders_${index}`, filter: { email: "jane.roe@example.com" } }));

    await tool.handler({ connection: "dev", database: "app", operations: [{ op: "deleteMany", collection: "orders", filter }] });
    await tool.handler({ connection: "dev", database: "app", operations: many });

    assert.equal(entries[0].request, 'app: deleteMany orders filter {"email":"?","ssn":{"$in":["?","?"]},"$or":[{"name":"?"},{"dob":{"$gte":{"$date":"?"}}}]}');
    assert.ok(entries[1].request.length <= 500);

    for (const secret of ["jane.roe@example.com", "000-00-0000", "Jane Roe", "1980-01-01"]) {
      assert.equal(JSON.stringify(entries).includes(secret), false, secret);
    }
  });

  it("logs a failure without the values the server quotes, while the agent still gets the whole text", async () => {
    const message = 'E11000 duplicate key error collection: app.users index: email_1 dup key: { email: "jane.roe@example.com" } Nothing was changed.';
    const { deps, entries } = depsWith([dev], { ok: false, message }, []);
    const tool = createLocalMongoWriteTools(deps, granted, context)[0];

    const answer = await tool.handler({ connection: "dev", database: "app", operations: [{ op: "insertMany", collection: "users", documents: [{ email: "jane.roe@example.com" }] }] });

    assert.equal(answer.text, message);
    assert.equal(entries[0].outcome, "failed");
    assert.equal(JSON.stringify(entries[0]).includes("jane.roe@example.com"), false);
    assert.match(entries[0].reason ?? "", /E11000 duplicate key error collection: app\.users index: … dup key: …/);
  });

  it("answers a refusal as an error with the reason, and logs it as refused", async () => {
    const calls: Call[] = [];
    const refused: MongoWriteAnswer = { ok: false, message: "Refused: operation 1 has an empty filter.", refused: true };
    const { deps, entries } = depsWith([dev], refused, calls);
    const tool = createLocalMongoWriteTools(deps, granted, context)[0];

    const answer = await tool.handler({ connection: "dev", database: "app", operations: [{ op: "deleteMany", collection: "orders", filter: {} }] });

    assert.equal(answer.isError, true);
    assert.match(answer.text, /empty filter/);
    assert.equal(entries[0].outcome, "refused");
  });

  it("refuses with the real writer a connection edited to a remote server, before any connection is made", async () => {
    const writer = new MongoWriter(new LocalMongoHostGate(async () => [CONTAINER], async () => ["172.18.0.5"]));
    const { deps, entries } = depsWith([edited], ok, []);
    const real = { ...deps, localMongo: { ...deps.localMongo!, writer } } as AgentDeps;
    const tool = createLocalMongoWriteTools(real, granted, context)[0];

    const answer = await tool.handler({ connection: "edited", database: "app", operations: [{ op: "insertMany", collection: "orders", documents: [{ a: 1 }] }] });

    assert.equal(answer.isError, true);
    assert.match(answer.text, /"db\.example\.com" isn't one/);
    assert.equal(entries[0].outcome, "refused");
  });

  it("takes only the four operations and a plain list: anything else never reaches the writer", () => {
    const tool = createLocalMongoWriteTools(depsWith([dev], ok, []).deps, granted, context)[0];
    const parse = (value: unknown) => (tool.input.operations as { safeParse: (value: unknown) => { success: boolean } }).safeParse(value).success;

    assert.equal(parse([{ op: "dropCollection", collection: "orders" }]), false);
    assert.equal(parse([{ op: "eval", collection: "orders", code: "1" }]), false);
    assert.equal(parse([]), false);
    assert.equal(parse(Array.from({ length: 21 }, () => ({ op: "deleteMany", collection: "orders", filter: { a: 1 } }))), false);
    assert.equal(parse([{ op: "deleteMany", collection: "orders", filter: { a: 1 } }]), true);
  });
});
