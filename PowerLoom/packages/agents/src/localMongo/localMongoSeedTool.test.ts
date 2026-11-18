import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { AzureResourceSettings, LocalMongoConnectionSettings } from "@powerloom/core";
import type { MongoSeedAnswer, MongoSeedRequest } from "@powerloom/mongo";
import type { DataAccessLog } from "../DataAccessLog";
import { READ_MONGO_INTEGRATION } from "../azure/azureIntegrations";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import { LOCAL_MONGO_INTEGRATION } from "./localMongoIntegration";
import { createLocalMongoSeedTools } from "./localMongoSeedTool";

const context = { vault: "work", agentId: "tester", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
const DEV_STRING = "mongodb://reader:dev-secret@dev.example.com:27017/";

const dev: AzureResourceSettings = { name: "dev-mongo", kind: "mongo", target: "dev.example.com:27017", secret: DEV_STRING, display: "dev.example.com:27017", enabled: true };
const scratch: LocalMongoConnectionSettings = { name: "scratch", server: "powerloom-mongo-work-scratch:27017", database: "", connectionString: "mongodb://powerloom:pw@powerloom-mongo-work-scratch:27017/?authSource=admin", enabled: true };

const both = { capabilities: { webAccess: false, integrations: { [LOCAL_MONGO_INTEGRATION]: true, [READ_MONGO_INTEGRATION]: true } } } as unknown as AgentDefinition;
const onlyLocal = { capabilities: { webAccess: false, integrations: { [LOCAL_MONGO_INTEGRATION]: true } } } as unknown as AgentDefinition;
const onlyRead = { capabilities: { webAccess: false, integrations: { [READ_MONGO_INTEGRATION]: true } } } as unknown as AgentDefinition;

interface Call {
  source: string;
  target: string;
  request: MongoSeedRequest;
}

const copied: MongoSeedAnswer = { ok: true, execution: { sourceDatabase: "Staging", targetDatabase: "app_test", dryRun: false, collections: [{ collection: "orders", status: "copied", documents: 12, bytes: 4096 }, { collection: "lines", status: "copied", documents: 30, bytes: 2048 }] } };

function depsWith(answer: MongoSeedAnswer, calls: Call[], options: { read?: boolean; local?: boolean } = {}): { deps: AgentDeps; entries: DataAccessEntry[] } {
  const entries: DataAccessEntry[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const outside = { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } };
  const seeder = { seed: async (source: string, target: string, request: MongoSeedRequest) => { calls.push({ source, target, request }); return answer; } };
  const azure = options.read === false ? null : { settings: { enabledKinds: { mongo: true }, resources: [dev], subscription: "" }, server: null, serviceBus: null, mongo: { reader: {}, connectionStrings: {} } };
  const localMongo = options.local === false ? null : { reader: {}, writer: {}, seeder, gate: {}, connections: [scratch] };

  return { deps: { outside, azure, localMongo } as unknown as AgentDeps, entries };
}

const input = { source: "dev.example.com:27017", target: "scratch", sourceDatabase: "Staging", targetDatabase: "app_test", collections: [{ collection: "orders", filter: { tenantId: "42" }, limit: 12 }, { collection: "lines", replace: true, copyIndexes: true }] };

describe("mongo_seed", () => {
  it("needs both grants, a local connection and a Read Azure Mongo account", () => {
    const { deps } = depsWith(copied, []);

    assert.deepEqual(createLocalMongoSeedTools(deps, onlyLocal, context), []);
    assert.deepEqual(createLocalMongoSeedTools(deps, onlyRead, context), []);
    assert.deepEqual(createLocalMongoSeedTools(depsWith(copied, [], { read: false }).deps, both, context), []);
    assert.deepEqual(createLocalMongoSeedTools(depsWith(copied, [], { local: false }).deps, both, context), []);
    assert.deepEqual(createLocalMongoSeedTools(deps, both, context).map((tool) => tool.name), ["mongo_seed"]);
  });

  it("is a destructive tool that tells a chat to dry-run first and ask, and names its caps", () => {
    const tool = createLocalMongoSeedTools(depsWith(copied, []).deps, both, context)[0];

    assert.equal(tool.annotations?.destructive, true);
    assert.match(tool.description, /dryRun first/);
    assert.match(tool.description, /ask for their go-ahead before the real run/);
    assert.match(tool.description, /50000 documents/);
  });

  it("reads the source with the string the read side gives, copies into the connection's saved string, and answers with the counts", async () => {
    const calls: Call[] = [];
    const tool = createLocalMongoSeedTools(depsWith(copied, calls).deps, both, context)[0];

    const answer = await tool.handler({ ...input, dryRun: false });

    assert.equal(calls[0].source, DEV_STRING);
    assert.equal(calls[0].target, scratch.connectionString);
    assert.deepEqual(calls[0].request, { sourceDatabase: "Staging", targetDatabase: "app_test", collections: input.collections, dryRun: false });
    assert.match(answer.text, /1\. orders: copied 12 documents, 4 KB/);
    assert.match(answer.text, /Copied 42 documents Staging to app_test\./);
  });

  it("logs the source and the target, the collections and the counts and sizes, and never a filter value, a document or a secret", async () => {
    const { deps, entries } = depsWith(copied, []);
    const tool = createLocalMongoSeedTools(deps, both, context)[0];

    await tool.handler({ ...input, collections: [{ collection: "orders", filter: { email: "jane.roe@example.com", tenantId: { $in: ["42", "43"] } }, limit: 12 }, { collection: "lines", replace: true, copyIndexes: true }] });

    const entry = entries[0];

    assert.equal(entry.kind, "mongo");
    assert.equal(entry.resource, "scratch");
    assert.equal(entry.target, "powerloom-mongo-work-scratch:27017/app_test");
    assert.equal(entry.outcome, "ok");
    assert.equal(entry.request, 'seed dev.example.com:27017/Staging to app_test: orders filter {"email":"?","tenantId":{"$in":["?","?"]}} limit 12; lines replace indexes');
    assert.equal(entry.rows, 42);
    assert.match(entry.reason ?? "", /42 documents, 6144 bytes, 2 collections: orders copied, lines copied/);

    for (const secret of ["jane.roe@example.com", "dev-secret", "pw@"]) {
      assert.equal(JSON.stringify(entry).includes(secret), false, secret);
    }
  });

  it("logs a dry run as one, and a refusal as refused", async () => {
    const refused: MongoSeedAnswer = { ok: false, message: "Refused: the filter of collection 1 (orders): Read only: $where can't be used in a filter.", refused: true };
    const dry = depsWith(copied, []);
    const guard = depsWith(refused, []);

    await createLocalMongoSeedTools(dry.deps, both, context)[0].handler({ ...input, dryRun: true });

    const answer = await createLocalMongoSeedTools(guard.deps, both, context)[0].handler(input);

    assert.match(dry.entries[0].request, /^\[dry run\] seed /);
    assert.equal(answer.isError, true);
    assert.equal(guard.entries[0].outcome, "refused");
  });

  it("answers a collection that failed as an error with the whole text, and logs it without the values the server quoted", async () => {
    const note = 'E11000 duplicate key error collection: app_test.orders index: _id_ dup key: { _id: "o-1" } Nothing of this collection was written.';
    const failed: MongoSeedAnswer = { ok: true, execution: { sourceDatabase: "Staging", targetDatabase: "app_test", dryRun: false, stoppedBy: "error", collections: [{ collection: "orders", status: "failed", documents: 0, bytes: 0, stoppedBy: "error", note }] } };
    const { deps, entries } = depsWith(failed, []);

    const answer = await createLocalMongoSeedTools(deps, both, context)[0].handler(input);

    assert.equal(answer.isError, true);
    assert.match(answer.text, /dup key: \{ _id: "o-1" \}/);
    assert.equal(entries[0].outcome, "failed");
    assert.equal(JSON.stringify(entries[0]).includes('"o-1"'), false);
    assert.match(entries[0].reason ?? "", /orders failed \(E11000 duplicate key error collection: app_test\.orders index: … dup key: …/);
  });

  it("reports a stop by a cap as the call's end, with what was kept, and the log says it stopped", async () => {
    const stopped: MongoSeedAnswer = { ok: true, execution: { sourceDatabase: "Staging", targetDatabase: "app_test", dryRun: false, stoppedBy: "bytes", collections: [{ collection: "orders", status: "copied", documents: 5, bytes: 100 }, { collection: "big", status: "stopped", documents: 0, bytes: 0, stoppedBy: "bytes", note: "Stopped by the cap on bytes before the end of this collection; nothing of it was written." }] } };
    const { deps, entries } = depsWith(stopped, []);

    const answer = await createLocalMongoSeedTools(deps, both, context)[0].handler(input);

    assert.equal(answer.isError, undefined);
    assert.match(answer.text, /Stopped early \(bytes\)/);
    assert.match(entries[0].reason ?? "", /stopped by bytes: orders copied, big stopped/);
  });

  it("takes a source only from the Read Azure accounts, never a local connection or any other name", () => {
    const tool = createLocalMongoSeedTools(depsWith(copied, []).deps, both, context)[0];
    const source = tool.input.source as { safeParse: (value: unknown) => { success: boolean } };

    assert.equal(source.safeParse("dev.example.com:27017").success, true);
    assert.equal(source.safeParse("scratch").success, false);
    assert.equal(source.safeParse("elsewhere:27017").success, false);
  });

  it("refuses with a message, not a connection, when the source's string can't be had", async () => {
    const calls: Call[] = [];
    const { deps } = depsWith(copied, calls);
    const noKey = { ...deps, azure: { ...deps.azure!, settings: { ...deps.azure!.settings, resources: [{ ...dev, secret: "" }] }, mongo: { reader: {}, connectionStrings: { readOnlyMongo: async () => ({ ok: false as const, message: "sign in again", denied: true }) } } } } as unknown as AgentDeps;

    const answer = await createLocalMongoSeedTools(noKey, both, context)[0].handler(input);

    assert.equal(answer.isError, true);
    assert.match(answer.text, /sign in again/);
    assert.deepEqual(calls, []);
  });
});
