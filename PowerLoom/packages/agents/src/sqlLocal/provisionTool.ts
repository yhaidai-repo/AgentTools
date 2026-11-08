import type { SqlInstanceConnection, SqlInstanceSummary } from "@powerloom/sandbox";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import { registerConnection } from "./connectionRegistry";
import { hostOfInstance } from "./instanceHost";
import { connectionNamed, pointsAt } from "./localConnections";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { instanceInput } from "./sqlLocalInputs";
import { defineSqlLocalTool } from "./sqlLocalTool";

const input = { name: instanceInput.describe("The new server's name, e.g. dev. It is also the Local SQL connection's name, so it must not be a Read SQL connection's name") };

export function provisionTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_provision",
    description: "Start a LOCAL SQL Server (a SQL Server 2022 container on this PC, reached by name inside PowerLoom's network, no port published) and register it as a Local SQL connection of this vault under the same name. The sign-in is handed to PowerLoom and never shown to you. The connection is usable by sql_execute, sql_query, sql_describe and sql_databases from the next run or chat session; load data into it with sql_local_load. If the server already exists it is registered, not recreated; a name whose connection is registered already is not registered twice. The first start pulls the image and takes minutes. In a chat, say what it will start and get the user's go-ahead first.",
    input,
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `provision ${value.name}`,
    handler: (value, environment) => provision(environment, value.name),
  });
}

async function provision(env: SqlLocalEnvironment, name: string): Promise<OutsideToolResult> {
  const clash = readSqlClash(env, name);

  if (clash) {
    return refused(clash);
  }

  const listed = await env.access.client.listSql(env.context.vault);

  if (!listed.ok) {
    return failure(listed);
  }

  return provisionAmong(env, name, listed.value);
}

async function provisionAmong(env: SqlLocalEnvironment, name: string, instances: SqlInstanceSummary[]): Promise<OutsideToolResult> {
  const existing = instances.find((instance) => instance.name === name);
  const host = hostOfInstance(instances, env.context.vault, name);
  const registered = connectionNamed(await env.options.readLocalSql(), name);

  if (registered && !pointsAt(registered, host)) {
    return refused(`${name} is a Local SQL connection of this vault that points at another server (${registered.server}): use another name, or remove that connection in Settings.`);
  }

  if (registered && existing) {
    return { text: `The local SQL Server ${name} (${host}, state ${existing.state}) exists and is registered as the Local SQL connection ${name} already: nothing to do. sql_databases lists its databases.` };
  }

  return start(env, name, { existed: existing !== undefined, registered: registered !== undefined });
}

function readSqlClash(env: SqlLocalEnvironment, name: string): string | null {
  const clashes = env.deps.sql?.connections.some((connection) => connection.name.toLowerCase() === name) ?? false;

  return clashes ? `${name} is a Read SQL connection of this vault: use another name, so a tool call can't mean either server.` : null;
}

function refused(message: string): OutsideToolResult {
  return { text: message, isError: true, refusal: message };
}

// An instance that exists already is adopted, so a provision whose registration failed (or whose server was removed) can be repeated.
async function start(env: SqlLocalEnvironment, name: string, state: { existed: boolean; registered: boolean }): Promise<OutsideToolResult> {
  const { client } = env.access;
  const answer = state.existed ? await client.sqlConnection(env.context.vault, name) : await client.provisionSql(env.context.vault, name, await env.options.readMemoryMb());

  if (!answer.ok) {
    return failure(answer);
  }

  if (state.registered) {
    return { text: `${startedText(answer.value, state.existed)} The Local SQL connection ${name} is registered already and points at it. ${databasesText(state.existed)}` };
  }

  const registration = await registerConnection(env, answer.value);

  return registration.ok ? { text: `${startedText(answer.value, state.existed)} ${registeredText(answer.value)} ${databasesText(state.existed)} Pass \`database\` when you query it.` } : { text: notRegisteredText(name, registration.message), isError: true };
}

function startedText(connection: SqlInstanceConnection, existed: boolean): string {
  const what = existed ? `The local SQL Server ${connection.name} existed already` : `Started the local SQL Server ${connection.name}`;

  return `${what} (${connection.host}, state ${connection.state}).`;
}

function registeredText(connection: SqlInstanceConnection): string {
  return `Registered it as the Local SQL connection ${connection.name} (server ${connection.host},${connection.port}, login ${connection.user}); it shows up in sql_execute and sql_query from the next run or chat session.`;
}

function databasesText(existed: boolean): string {
  return existed ? "Its databases are listed by sql_databases." : "It has no databases of yours yet: sql_local_load puts a snapshot into one.";
}

function notRegisteredText(name: string, message: string): string {
  return `The local SQL Server ${name} is running, but registering it as a Local SQL connection failed: ${message} Repeat sql_local_provision with the same name to register it again, or ask a person to add it in Settings → Data access → Local SQL.`;
}
