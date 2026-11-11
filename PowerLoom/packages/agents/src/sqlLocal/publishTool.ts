import type { SqlPortPublication } from "@powerloom/sandbox";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import { guardReplacement } from "./activityGuard";
import { keepConnection } from "./connectionUpkeep";
import { hostAddressOf } from "./instanceHost";
import { connectionNamed, pointsAt } from "./localConnections";
import type { PublishInput } from "./models/PublishInput";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { instanceInput, portInput } from "./sqlLocalInputs";
import { defineSqlLocalTool } from "./sqlLocalTool";

export function publishTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_publish",
    description: "Make a local SQL Server reachable from this PC: publish a port on the PC's loopback (127.0.0.1 only) so programs running on the PC (a local stack, a SQL client) connect to localhost,<port>. The port is `port` when given; else the one the vault's Local SQL connection remembers, when it is free; else the first free one of PowerLoom's configured range. A server that has no port yet is stopped, removed and created again with it (the same image build, memory limit and network, on the same data and backup volumes, so its databases, backups and template stay); a server that was stopped is recreated and left stopped. SQL Server is down for a minute and open connections are cut. If the new container does not start, the old one is created again as it was, and the answer says whether that worked. A server that has a port already is left alone unless another `port` is asked for. The connection to it inside PowerLoom does not change, but it remembers the new port. Refused while another agent holds a claim on the server (sql_local_claim) or wrote to it in the last 15 minutes (sql_local_status shows who). In a chat, say what will be restarted and get the user's go-ahead first.",
    input: { name: instanceInput, port: portInput },
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `publish a port of ${value.name}${value.port ? ` (${value.port})` : ""}`,
    handler: (value, environment) => publish(environment, value),
  });
}

async function publish(env: SqlLocalEnvironment, value: PublishInput): Promise<OutsideToolResult> {
  const listed = await env.access.client.listSql(env.context.vault);

  if (!listed.ok) {
    return failure(listed);
  }

  const current = listed.value.find((instance) => instance.name === value.name);

  if (current?.hostPort && (value.port === undefined || value.port === current.hostPort)) {
    return withUpkeep(env, value.name, current, unchangedText(value.name, current.hostPort));
  }

  const blocked = await guardReplacement(env, value.name, "port change (a restart)");

  return blocked ?? change(env, value);
}

async function change(env: SqlLocalEnvironment, value: PublishInput): Promise<OutsideToolResult> {
  const registered = connectionNamed(await env.options.readLocalSql(), value.name);
  const wish = { hostPort: value.port, preferredHostPort: registered?.hostPort ?? undefined };
  const answer = await env.access.client.publishSqlPort(env.context.vault, value.name, wish);

  return answer.ok ? withUpkeep(env, value.name, answer.value, changedText(answer.value)) : failure(answer);
}

// The vault's Local SQL connection of that name, when it points at this server, remembers the port the server has now.
async function withUpkeep(env: SqlLocalEnvironment, name: string, instance: { host: string; hostPort: number | null }, text: string): Promise<OutsideToolResult> {
  const registered = connectionNamed(await env.options.readLocalSql(), name);

  if (!registered || !pointsAt(registered, instance.host)) {
    return { text };
  }

  const upkeep = await keepConnection(env, registered, instance.hostPort, false);

  return { text: [text, upkeep.text].filter((part) => part).join(" "), isError: upkeep.failed || undefined };
}

function unchangedText(name: string, hostPort: number): string {
  return `${name} publishes ${hostAddressOf(hostPort)} on this PC (127.0.0.1 only) already: nothing was changed.`;
}

function changedText(result: SqlPortPublication): string {
  const address = hostAddressOf(result.hostPort);

  if (!result.recreated) {
    return result.hostPort ? unchangedText(result.name, result.hostPort) : `${result.name} was left as it is.`;
  }

  if (!address) {
    return `${result.name} was recreated but publishes no port on this PC: look at sql_local_status.`;
  }

  const before = result.previousHostPort ? `It published ${hostAddressOf(result.previousHostPort)} before. ` : "It had no port on this PC before. ";

  return `Published ${result.name} at ${address} on this PC (127.0.0.1 only). ${before}The container ${result.host} was stopped, removed and created again with the port, on the same data and backup volumes: its databases, backups and template were kept. The Local SQL connection ${result.name} still points at ${result.host} inside PowerLoom's network and needs no change. ${stateText(result.state)}`;
}

function stateText(state: string): string {
  if (state === "running") {
    return "SQL Server answers.";
  }

  return state === "starting" ? "SQL Server is still starting: check sql_local_status in a minute." : `The container was stopped before and is left stopped (${state}), as it was.`;
}
