import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { DEFAULT_MONGO_WRITE_LIMITS, mongoExecutionText, type MongoOperation, type MongoWriteAnswer } from "@powerloom/mongo";
import { z } from "zod";
import type { AgentDeps } from "../models/AgentDeps";
import type { LocalMongoAccess } from "../models/LocalMongoAccess";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import { isGranted } from "../sqlTools";
import { LOCAL_MONGO_INTEGRATION } from "./localMongoIntegration";
import { loggedReasonOf, mongoWriteRequestText } from "./mongoWriteRequestText";

const document = z.record(z.string(), z.unknown());
const collection = z.string().min(1).describe("The collection, e.g. orders (created when it does not exist)");

const operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("insertMany"), collection, documents: z.array(document).min(1).describe('The documents to add, e.g. [{ "status": "open", "total": 12.5 }]; each without an _id gets one') }),
  z.object({ op: z.literal("updateMany"), collection, filter: document.describe('Which documents, e.g. { "status": "open" }; never empty'), update: document.describe('Update operators only, e.g. { "$set": { "status": "closed" } }; no upsert') }),
  z.object({ op: z.literal("replaceOne"), collection, filter: document.describe("Which document (the first match is replaced); never empty"), replacement: document.describe("The whole new document, without update operators") }),
  z.object({ op: z.literal("deleteMany"), collection, filter: document.describe("Which documents; never empty") }),
]);

// The Local Mongo write tool (user decision 2026-11-18), for an agent with the `localMongo` grant while its vault's Local Mongo is
// on with at least one usable connection. It mirrors sql_execute: the operations run in order in one transaction on the
// server's replica set, committed at the end or rolled back whole, and a dry run rolls back for real. MongoWriter checks the
// connection's host on every call and refuses what the guards forbid. Every call goes to the data access log, a dry run too,
// with the filters and the counts and never the documents.
export function createLocalMongoWriteTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  const access = deps.localMongo;

  if (!isGranted(agent, LOCAL_MONGO_INTEGRATION) || !access || access.connections.length === 0) {
    return [];
  }

  const names = access.connections.map((connection) => connection.name) as [string, ...string[]];
  const connection = z.enum(names).describe(`The local server to change: ${access.connections.map((entry) => `${entry.name} (server ${entry.server})`).join("; ")}`);

  return [writeTool(deps, context, access, connection)];
}

function writeTool(deps: AgentDeps, context: OutsideAccessContext, access: LocalMongoAccess, connection: z.ZodEnum<Record<string, string>>) {
  return defineOutsideTool(deps.outside, context, {
    name: "mongo_write",
    description: `Change a LOCAL Mongo database (Local Mongo: only a server on this PC): an ordered list of operations (insertMany, updateMany, replaceOne, deleteMany), all in ONE transaction that commits at the end or is rolled back whole when any operation fails. Set dryRun to run them and roll everything back, to see the counts first (and the ids an insert would give). An empty filter ({}) is refused, but a filter that matches everything anyway is not: dryRun shows how many documents a call reaches. $where, $function, $accumulator, upserts and system collections are refused; at most ${DEFAULT_MONGO_WRITE_LIMITS.maxOperations} operations and ${DEFAULT_MONGO_WRITE_LIMITS.maxDocuments} documents in one call. Documents and filters are JSON, with Extended JSON for ids and dates ({ "$oid": "…" }, { "$date": "2026-01-02T03:04:05Z" }). A server that isn't on this PC is refused. Read what you changed with mongo_find. In a chat, run it with dryRun first, show the user what it will change and ask for their go-ahead before the real run.`,
    input: {
      connection,
      database: z.string().trim().min(1).describe("The database to change, e.g. app_test"),
      operations: z.array(operation).min(1).max(DEFAULT_MONGO_WRITE_LIMITS.maxOperations).describe("The operations, run in this order in one transaction"),
      dryRun: z.boolean().optional().describe("true = run everything, report it, then roll it back: nothing changes. Default false = commit."),
    },
    annotations: { destructive: true },
    resource: (input) => resourceOf(access, input.connection, input.database),
    request: (input) => mongoWriteRequestText(input.database, input.operations as MongoOperation[], input.dryRun),
    handler: async (input) => executeResult(await access.writer.execute(connectionStringOf(access, input.connection), input.operations as MongoOperation[], { database: input.database, dryRun: input.dryRun })),
  });
}

function executeResult(answer: MongoWriteAnswer): OutsideToolResult {
  if (!answer.ok) {
    return { text: answer.message, isError: true, refusal: answer.refused ? answer.message : undefined, denied: answer.denied, logReason: loggedReasonOf(answer.message) };
  }

  const reached = answer.execution.operations.reduce((total, result) => total + (result.inserted ?? 0) + (result.modified ?? 0) + (result.deleted ?? 0), 0);

  return { text: mongoExecutionText(answer.execution), rows: reached };
}

function resourceOf(access: LocalMongoAccess, name: string, database: string) {
  const connection = access.connections.find((entry) => entry.name === name)!;

  return { kind: "mongo" as const, resource: connection.name, target: `${connection.server}/${database}` };
}

function connectionStringOf(access: LocalMongoAccess, name: string): string {
  return access.connections.find((connection) => connection.name === name)!.connectionString;
}
