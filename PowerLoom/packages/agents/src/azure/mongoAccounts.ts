import type { AgentDefinition } from "@agenttools/config";
import type { AzureResourceSettings, LocalMongoConnectionSettings } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import type { LocalMongoAccess } from "../models/LocalMongoAccess";
import type { MongoAccess } from "../models/MongoAccess";
import { LOCAL_MONGO_INTEGRATION } from "../localMongo/localMongoIntegration";
import { isGranted } from "../sqlTools";
import { READ_MONGO_INTEGRATION } from "./azureIntegrations";
import type { MongoAccount } from "./models/MongoAccount";
import type { MongoConnectionAnswer } from "./models/MongoConnectionAnswer";

// Every server the agent's Mongo tools may read: the vault's enabled Read Azure Mongo resources (with the agent's and the
// vault's switches on) and the vault's usable Local Mongo connections (with the agent's grant on). A name is used once.
export function mongoAccountsOf(deps: AgentDeps, agent: AgentDefinition): MongoAccount[] {
  return [...readAccountsOf(deps, agent), ...localAccountsOf(deps.localMongo, agent)];
}

/** Whether the agent has the Read Azure Mongo grant, which names the group the tools show under. */
export function hasReadMongo(agent: AgentDefinition): boolean {
  return isGranted(agent, READ_MONGO_INTEGRATION);
}

/** The agent's Read Azure Mongo accounts alone (with the agent's and the vault's switches on): the servers a copy may read from. */
export function readAccountsOf(deps: AgentDeps, agent: AgentDefinition): MongoAccount[] {
  const mongo = deps.azure?.mongo ?? null;
  const isOn = hasReadMongo(agent) && deps.azure?.settings.enabledKinds.mongo === true;
  const resources = deps.azure?.settings.resources.filter((resource) => resource.kind === "mongo" && resource.enabled) ?? [];

  return isOn && mongo ? resources.map((resource) => readAccountOf(mongo, resources, resource)) : [];
}

function readAccountOf(mongo: MongoAccess, resources: AzureResourceSettings[], resource: AzureResourceSettings): MongoAccount {
  return {
    target: resource.target,
    label: `${resource.target} (${resource.name})`,
    resource: { kind: "mongo", resource: resource.target, target: resource.target },
    reader: mongo.reader,
    connect: () => readConnectionOf(mongo, resources, resource.target),
  };
}

// A server outside Cosmos has its connection string in Settings; a Cosmos account's is fetched with the sign-in.
function readConnectionOf(mongo: MongoAccess, resources: AzureResourceSettings[], target: string): Promise<MongoConnectionAnswer> {
  const stored = resources.find((entry) => entry.target === target)?.secret ?? "";

  return stored ? Promise.resolve({ ok: true, connectionString: stored }) : mongo.connectionStrings.readOnlyMongo(target);
}

function localAccountsOf(local: LocalMongoAccess | null | undefined, agent: AgentDefinition): MongoAccount[] {
  return local && isGranted(agent, LOCAL_MONGO_INTEGRATION) ? local.connections.map((connection) => localAccountOf(local, connection)) : [];
}

function localAccountOf(local: LocalMongoAccess, connection: LocalMongoConnectionSettings): MongoAccount {
  return {
    target: connection.name,
    label: `${connection.name} (a local Mongo on this PC, server ${connection.server}, its own database ${connection.database || "none"})`,
    resource: { kind: "mongo", resource: connection.name, target: `${connection.server}/${connection.database || "default"}` },
    reader: local.reader,
    connect: () => checkedConnectionOf(local, connection),
  };
}

// The stored string goes through the host check on every call, so a connection edited to a remote server is refused, not
// trusted from the day it was saved. What is read with is the string the check returns.
async function checkedConnectionOf(local: LocalMongoAccess, connection: LocalMongoConnectionSettings): Promise<MongoConnectionAnswer> {
  const target = await local.gate.check(connection.connectionString);

  return target.ok ? { ok: true, connectionString: target.connectionString } : { ok: false, message: target.message, refused: true };
}
