import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { instanceInput } from "./sqlLocalInputs";
import { backupsText, instancesText } from "./sqlLocalResults";
import { defineSqlLocalTool } from "./sqlLocalTool";

const input = { name: instanceInput.optional().describe("A server whose backups to list as well (their ids are what sql_local_restore takes)") };

export function listTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_list",
    readOnly: true,
    description: "List this vault's local SQL Servers (name, state, host, created); with `name`, also that server's backups (id, kind template, manual or auto, database, label, size).",
    input,
    instance: (value) => value.name ?? "",
    request: (value) => (value.name ? `list backups of ${value.name}` : "list servers"),
    handler: (value, environment) => list(environment, value.name),
  });
}

async function list(env: SqlLocalEnvironment, name?: string): Promise<OutsideToolResult> {
  const instances = await env.access.client.listSql(env.context.vault);

  if (!instances.ok) {
    return failure(instances);
  }

  const servers = instancesText(env.context.vault, instances.value);

  return name ? withBackups(env, name, servers) : servers;
}

async function withBackups(env: SqlLocalEnvironment, name: string, servers: OutsideToolResult): Promise<OutsideToolResult> {
  const backups = await env.access.client.listSqlBackups(env.context.vault, name);

  return backups.ok ? { ...servers, text: `${servers.text}\n\n${backupsText(name, backups.value)}` } : failure(backups);
}
