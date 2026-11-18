import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { DEFAULT_MONGO_SEED_LIMITS, mongoSeedText, type MongoSeedAnswer, type MongoSeedCollection, type MongoSeedExecution } from "@powerloom/mongo";
import { z } from "zod";
import { hasReadMongo, readAccountsOf } from "../azure/mongoAccounts";
import type { MongoAccount } from "../azure/models/MongoAccount";
import type { AgentDeps } from "../models/AgentDeps";
import type { LocalMongoAccess } from "../models/LocalMongoAccess";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { OutsideResource } from "../models/OutsideResource";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import { isGranted } from "../sqlTools";
import { LOCAL_MONGO_INTEGRATION } from "./localMongoIntegration";
import type { SeedInput } from "./models/SeedInput";
import { loggedReasonOf, shapeOf } from "./mongoWriteRequestText";

const MB = 1024 * 1024;

const collection = z.object({
  collection: z.string().min(1).describe("The collection to copy, e.g. orders; it is written under the same name"),
  filter: z.record(z.string(), z.unknown()).optional().describe('Only the documents that match, e.g. { "tenantId": "42" }; all when left out. Extended JSON for ids and dates. $where and the other server-side JavaScript are refused'),
  limit: z.number().int().min(1).optional().describe("At most this many documents"),
  replace: z.boolean().optional().describe("true = empty the target collection first (in the same transaction, so a failed copy leaves it as it was). Default false = add to what is there; a document with an _id that exists already fails the collection"),
  copyIndexes: z.boolean().optional().describe("true = create the source collection's indexes on the target after its documents are copied"),
});

// The Local Mongo seeding tool (stage 3, user decision 2026-11-18, F-190: a copy from a dev server is allowed). It needs both
// grants: Local Mongo for the target and Read Azure: Mongo for the source it reads. The source is only read, with the read
// guards on the filters; the target's host is checked on every call. Every call goes to the data access log, a dry run too,
// with the shape of the filters and the counts and never a document or a filter value.
export function createLocalMongoSeedTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  const access = deps.localMongo;
  const sources = readAccountsOf(deps, agent);

  if (!isGranted(agent, LOCAL_MONGO_INTEGRATION) || !hasReadMongo(agent) || !access || access.connections.length === 0 || sources.length === 0) {
    return [];
  }

  const source = z.enum(sources.map((entry) => entry.target) as [string, ...string[]]).describe(`The server to copy from (read only): ${sources.map((entry) => entry.label).join("; ")}`);
  const target = z.enum(access.connections.map((connection) => connection.name) as [string, ...string[]]).describe(`The local server to copy into: ${access.connections.map((entry) => `${entry.name} (server ${entry.server})`).join("; ")}`);

  return [seedTool(deps, context, access, sources, source, target)];
}

function seedTool(deps: AgentDeps, context: OutsideAccessContext, access: LocalMongoAccess, sources: MongoAccount[], source: z.ZodEnum<Record<string, string>>, target: z.ZodEnum<Record<string, string>>) {
  const limits = DEFAULT_MONGO_SEED_LIMITS;

  return defineOutsideTool(deps.outside, context, {
    name: "mongo_seed",
    description: `Copy collections from a Mongo server you can read (Read Azure: Mongo) into a LOCAL Mongo database (Local Mongo: only a server on this PC), to give a test its data. Each collection has an optional filter and limit; documents are copied as they are (ids, dates and decimals keep their types). Nothing is changed in the source, and no collection of the target is touched unless it is listed; replace empties a listed one first. Each collection is copied in one transaction: it is kept whole or not at all. At most ${limits.maxCollections} collections, ${limits.maxDocuments} documents, ${Math.round(limits.maxBytes / MB)} MB and ${Math.round(limits.maxTimeMs / 1000)} seconds in one call: a call that reaches a cap stops cleanly, keeps the collections it finished and says which were not copied. Set dryRun to read the source under the same caps and answer with the counts, writing nothing. Whatever it copies is data of the source, possibly personal or health data: copy only what the test needs (a filter and a limit). In a chat, run it with dryRun first, show the user what it will copy and ask for their go-ahead before the real run.`,
    input: {
      source,
      target,
      sourceDatabase: z.string().trim().min(1).describe("The database of the source server to read, e.g. Staging"),
      targetDatabase: z.string().trim().min(1).describe("The database of the local server to write, e.g. app_test"),
      collections: z.array(collection).min(1).max(limits.maxCollections).describe("The collections to copy, in this order"),
      dryRun: z.boolean().optional().describe("true = read and count, write nothing. Default false = copy."),
    },
    annotations: { destructive: true },
    resource: (input) => resourceOf(access, input.target, input.targetDatabase),
    request: (input) => requestText(input.source, input.sourceDatabase, input.targetDatabase, input.collections as MongoSeedCollection[], input.dryRun),
    handler: async (input) => seededResult(await seed(access, sources, input)),
  });
}

// The source's connection string comes first (a refused fetch is the call's answer); the writer-side checks run in the seeder.
async function seed(access: LocalMongoAccess, sources: MongoAccount[], input: SeedInput): Promise<MongoSeedAnswer> {
  const connection = await sources.find((entry) => entry.target === input.source)!.connect();

  if (!connection.ok) {
    return { ok: false, message: connection.message, refused: connection.refused, denied: connection.denied };
  }

  const targetString = access.connections.find((entry) => entry.name === input.target)!.connectionString;

  return access.seeder.seed(connection.connectionString, targetString, { sourceDatabase: input.sourceDatabase, targetDatabase: input.targetDatabase, collections: input.collections as MongoSeedCollection[], dryRun: input.dryRun });
}

function seededResult(answer: MongoSeedAnswer): OutsideToolResult {
  if (!answer.ok) {
    return { text: answer.message, isError: true, refusal: answer.refused ? answer.message : undefined, denied: answer.denied, logReason: loggedReasonOf(answer.message) };
  }

  const execution = answer.execution;
  const failed = execution.collections.some((entry) => entry.status === "failed");

  return { text: mongoSeedText(execution), rows: copiedDocuments(execution), note: summaryOf(execution), ...(failed ? { isError: true, logReason: loggedReasonOf(summaryOf(execution)) } : {}) };
}

function copiedDocuments(execution: MongoSeedExecution): number {
  return execution.collections.reduce((total, entry) => total + entry.documents, 0);
}

// What the log keeps of the outcome: counts and sizes per status, never a document, and the notes without the values a server quotes.
function summaryOf(execution: MongoSeedExecution): string {
  const bytes = execution.collections.reduce((total, entry) => total + entry.bytes, 0);
  const statuses = execution.collections.map((entry) => `${entry.collection} ${entry.status}${entry.note && entry.status === "failed" ? ` (${loggedReasonOf(entry.note)})` : ""}`).join(", ");

  return `${copiedDocuments(execution)} documents, ${bytes} bytes, ${execution.collections.length} collections${execution.stoppedBy ? `, stopped by ${execution.stoppedBy}` : ""}: ${statuses}`;
}

function resourceOf(access: LocalMongoAccess, name: string, database: string): OutsideResource {
  const connection = access.connections.find((entry) => entry.name === name)!;

  return { kind: "mongo", resource: connection.name, target: `${connection.server}/${database}` };
}

// The source and target, and per collection its filter's shape (fields and operators, never values), its limit and its flags.
function requestText(source: string, sourceDatabase: string, targetDatabase: string, collections: MongoSeedCollection[], dryRun: boolean | undefined): string {
  return `${dryRun ? "[dry run] " : ""}seed ${source}/${sourceDatabase} to ${targetDatabase}: ${collections.map(collectionText).join("; ")}`.slice(0, 500);
}

function collectionText(entry: MongoSeedCollection): string {
  const parts = [entry.collection, entry.filter ? `filter ${shapeOf(entry.filter)}` : "", entry.limit ? `limit ${entry.limit}` : "", entry.replace ? "replace" : "", entry.copyIndexes ? "indexes" : ""];

  return parts.filter((part) => part !== "").join(" ");
}
