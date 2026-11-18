import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { AzureResourceSettings, LocalMongoConnectionSettings } from "@powerloom/core";
import { LocalMongoHostGate } from "@powerloom/mongo";
import type { DataAccessLog } from "../DataAccessLog";
import { LOCAL_MONGO_INTEGRATION } from "../localMongo/localMongoIntegration";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import { READ_MONGO_INTEGRATION } from "./azureIntegrations";
import { createMongoTools } from "./mongoTools";

const context = { vault: "work-projects", agentId: "tester", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
const LOCAL_STRING = "mongodb://powerloom:pw@powerloom-mongo-shop-main:27017/?authSource=admin";
const REMOTE_STRING = "mongodb://reader:pw@db.example.com:27017/";
const CONTAINER = { name: "powerloom-mongo-shop-main", address: "172.18.0.5" };

const dev: LocalMongoConnectionSettings = { name: "dev", server: "powerloom-mongo-shop-main:27017", database: "app", connectionString: LOCAL_STRING, enabled: true };
const edited: LocalMongoConnectionSettings = { name: "edited", server: "db.example.com:27017", database: "app", connectionString: REMOTE_STRING, enabled: true };
const remoteAccount: AzureResourceSettings = { name: "on-prem", kind: "mongo", target: "10.0.0.7:27017", secret: "mongodb://r:p@10.0.0.7:27017/", display: "10.0.0.7:27017", enabled: true };

function agentWith(integrations: Record<string, boolean>): AgentDefinition {
  return { capabilities: { webAccess: false, integrations } } as unknown as AgentDefinition;
}

function depsWith(options: { local?: LocalMongoConnectionSettings[]; read?: boolean }): { deps: AgentDeps; used: string[]; entries: DataAccessEntry[] } {
  const used: string[] = [];
  const entries: DataAccessEntry[] = [];
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const outside = { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } };
  const reader = { find: async (connectionString: string) => { used.push(connectionString); return { ok: true as const, documents: [{ status: "open" }], truncated: false }; } };
  const gate = new LocalMongoHostGate(async () => [CONTAINER], async () => ["172.18.0.5"]);
  const localMongo = options.local ? { reader, gate, connections: options.local } : null;
  const azure = options.read ? { settings: { enabledKinds: { mongo: true }, resources: [remoteAccount], subscription: "" }, server: null, serviceBus: null, mongo: { reader, connectionStrings: {} } } : null;

  return { deps: { outside, azure, localMongo } as unknown as AgentDeps, used, entries };
}

describe("the Mongo tools over Local Mongo", () => {
  it("offer nothing to an agent without the grant, whatever the vault has", () => {
    const { deps } = depsWith({ local: [dev] });

    assert.deepEqual(createMongoTools(deps, agentWith({}), context), []);
    assert.deepEqual(createMongoTools(deps, agentWith({ [LOCAL_MONGO_INTEGRATION]: false }), context), []);
  });

  it("offer nothing when the vault has no usable local connection", () => {
    const { deps } = depsWith({});

    assert.deepEqual(createMongoTools(deps, agentWith({ [LOCAL_MONGO_INTEGRATION]: true }), context), []);
  });

  it("read a local connection with the string the host check returns, held to the one server, and log it", async () => {
    const { deps, used, entries } = depsWith({ local: [dev] });
    const find = createMongoTools(deps, agentWith({ [LOCAL_MONGO_INTEGRATION]: true }), context).find((tool) => tool.name === "mongo_find")!;

    const answer = await find.handler({ account: "dev", database: "app", collection: "orders" });

    assert.equal(answer.isError, undefined);
    assert.equal(used.length, 1);
    assert.equal(new URL(used[0]).searchParams.get("directConnection"), "true");
    assert.deepEqual(entries.map((entry) => [entry.kind, entry.resource, entry.target, entry.outcome]), [["mongo", "dev", "powerloom-mongo-shop-main:27017/app", "ok"]]);
  });

  it("refuse, on every call, a connection whose string was edited to a remote server, and never read it", async () => {
    const { deps, used, entries } = depsWith({ local: [edited] });
    const find = createMongoTools(deps, agentWith({ [LOCAL_MONGO_INTEGRATION]: true }), context).find((tool) => tool.name === "mongo_find")!;

    const answer = await find.handler({ account: "edited", database: "app", collection: "orders" });

    assert.equal(answer.isError, true);
    assert.match(answer.text, /db.example.com/);
    assert.deepEqual(used, []);
    assert.equal(entries[0].outcome, "refused");
  });

  it("serve the Read Azure accounts and the local connections together for an agent with both grants, each by its own string", async () => {
    const { deps, used } = depsWith({ local: [dev], read: true });
    const tools = createMongoTools(deps, agentWith({ [READ_MONGO_INTEGRATION]: true, [LOCAL_MONGO_INTEGRATION]: true }), context);
    const find = tools.find((tool) => tool.name === "mongo_find")!;

    await find.handler({ account: "10.0.0.7:27017", database: "a", collection: "c" });
    await find.handler({ account: "dev", database: "a", collection: "c" });

    assert.equal(used[0], remoteAccount.secret);
    assert.match(used[1], /powerloom-mongo-shop-main/);
  });

  it("do not give an agent with only the Read Azure grant the local connections", () => {
    const { deps } = depsWith({ local: [dev], read: true });
    const find = createMongoTools(deps, agentWith({ [READ_MONGO_INTEGRATION]: true }), context).find((tool) => tool.name === "mongo_find")!;

    assert.equal(JSON.stringify(find.input.account).includes("dev"), false);
  });
});
