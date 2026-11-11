import type { SqlConnectionSettings } from "@powerloom/core";
import type { SqlInstanceConnection, SqlInstanceSummary } from "@powerloom/sandbox";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import { registerConnection } from "./connectionRegistry";
import { keepConnection } from "./connectionUpkeep";
import { hostAddressOf, hostOfInstance } from "./instanceHost";
import { connectionNamed, pointsAt } from "./localConnections";
import type { ProvisionInput } from "./models/ProvisionInput";
import type { ProvisionState } from "./models/ProvisionState";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { instanceInput, portInput } from "./sqlLocalInputs";
import { defineSqlLocalTool } from "./sqlLocalTool";

const input = {
  name: instanceInput.describe("The new server's name, e.g. dev. It is also the Local SQL connection's name, so it must not be a Read SQL connection's name"),
  port: portInput,
};

export function provisionTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_provision",
    description: "Start a LOCAL SQL Server (a SQL Server 2022 container on this PC) and register it as a Local SQL connection of this vault under the same name. PowerLoom reaches it by name inside its network; programs running on this PC (a local stack, a SQL client) reach it at localhost,<port>, because the container also publishes a port on the PC's loopback (127.0.0.1) only, never on the network. The port is `port` when given; else the one the vault's Local SQL connection of that name remembers (so a server removed and provisioned again keeps its port while it is free); else the first free one of PowerLoom's configured range. The connection remembers the port; sql_local_status and sql_local_list show it. The sign-in is handed to PowerLoom and never shown to you. The connection is usable by sql_execute, sql_query, sql_describe and sql_databases from the next run or chat session; load data into it with sql_local_load. If the server already exists it is registered, not recreated (one that has no port on the PC yet gets one with sql_local_publish); a name whose connection is registered already is not registered twice, and one that a remove switched off is switched on again. The first start pulls the image and takes minutes. In a chat, say what it will start and get the user's go-ahead first.",
    input,
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `provision ${value.name}${value.port ? ` on port ${value.port}` : ""}`,
    handler: (value, environment) => provision(environment, value),
  });
}

async function provision(env: SqlLocalEnvironment, value: ProvisionInput): Promise<OutsideToolResult> {
  const clash = readSqlClash(env, value.name);

  if (clash) {
    return refused(clash);
  }

  const listed = await env.access.client.listSql(env.context.vault);

  if (!listed.ok) {
    return failure(listed);
  }

  return provisionAmong(env, value, listed.value);
}

async function provisionAmong(env: SqlLocalEnvironment, value: ProvisionInput, instances: SqlInstanceSummary[]): Promise<OutsideToolResult> {
  const { name } = value;
  const existing = instances.find((instance) => instance.name === name);
  const host = hostOfInstance(instances, env.context.vault, name);
  const registered = connectionNamed(await env.options.readLocalSql(), name);

  if (registered && !pointsAt(registered, host)) {
    return refused(`${name} is a Local SQL connection of this vault that points at another server (${registered.server}): use another name, or remove that connection in Settings.`);
  }

  if (registered && existing) {
    return adopted(env, value, registered, existing, host);
  }

  return start(env, value, { existed: existing !== undefined, registered });
}

// The server and its connection both exist: nothing is started; the connection is made to remember the port the server has.
async function adopted(env: SqlLocalEnvironment, value: ProvisionInput, registered: SqlConnectionSettings, existing: SqlInstanceSummary, host: string): Promise<OutsideToolResult> {
  const upkeep = await keepConnection(env, registered, existing.hostPort, false);
  const text = `The local SQL Server ${value.name} (${host}, state ${existing.state}) exists and is registered as the Local SQL connection ${value.name} already: nothing to do. ${hostPortText(existing.hostPort, value.port)} ${upkeep.text} sql_databases lists its databases.`;

  return { text, isError: upkeep.failed || undefined };
}

function readSqlClash(env: SqlLocalEnvironment, name: string): string | null {
  const clashes = env.deps.sql?.connections.some((connection) => connection.name.toLowerCase() === name) ?? false;

  return clashes ? `${name} is a Read SQL connection of this vault: use another name, so a tool call can't mean either server.` : null;
}

function refused(message: string): OutsideToolResult {
  return { text: message, isError: true, refusal: message };
}

// An instance that exists already is adopted, so a provision whose registration failed (or whose server was removed) can be repeated.
async function start(env: SqlLocalEnvironment, value: ProvisionInput, state: ProvisionState): Promise<OutsideToolResult> {
  const { client } = env.access;
  const { name } = value;
  const wish = { hostPort: value.port, preferredHostPort: state.registered?.hostPort ?? undefined };
  const answer = state.existed ? await client.sqlConnection(env.context.vault, name) : await client.provisionSql(env.context.vault, name, await env.options.readMemoryMb(), wish);

  if (!answer.ok) {
    return failure(answer);
  }

  const started = startedText(answer.value, state.existed, value.port ?? state.registered?.hostPort ?? undefined);

  if (state.registered) {
    return keptRegistration(env, value, state.registered, answer.value, started);
  }

  const registration = await registerConnection(env, answer.value);

  return registration.ok ? { text: `${started} ${registeredText(answer.value)} ${databasesText(state.existed)} Pass \`database\` when you query it.` } : { text: notRegisteredText(name, registration.message), isError: true };
}

// The connection exists (a remove that kept the data left it switched off): it stays and follows the server.
async function keptRegistration(env: SqlLocalEnvironment, value: ProvisionInput, registered: SqlConnectionSettings, connection: SqlInstanceConnection, started: string): Promise<OutsideToolResult> {
  const upkeep = await keepConnection(env, registered, connection.hostPort, true);
  const text = `${started} The Local SQL connection ${value.name} is registered already and points at it. ${upkeep.text} ${databasesText(false)}`;

  return { text, isError: upkeep.failed || undefined };
}

function startedText(connection: SqlInstanceConnection, existed: boolean, wantedPort: number | undefined): string {
  const what = existed ? `The local SQL Server ${connection.name} existed already` : `Started the local SQL Server ${connection.name}`;

  return `${what} (${connection.host}, state ${connection.state}). ${hostPortText(connection.hostPort, wantedPort)}`;
}

// A port wanted (named, or remembered by the connection) on a server that is not published there: said, not hidden.
function hostPortText(hostPort: number | null | undefined, wantedPort: number | undefined): string {
  const address = hostAddressOf(hostPort);

  if (address && wantedPort && wantedPort !== hostPort) {
    return `It is published at ${address} on this PC (127.0.0.1 only), not on the port ${wantedPort} wanted: a local stack set to that port needs ${address}; sql_local_publish with that port recreates the container with it.`;
  }

  if (address) {
    return `From this PC (127.0.0.1 only): ${address}.`;
  }

  return "It publishes no port on this PC: sql_local_publish gives it one, for programs running on the PC.";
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
