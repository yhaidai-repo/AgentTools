import { toMarkdownTable } from "@powerloom/sql";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { activeClaim } from "./activeClaim";
import { recentWrites } from "./activityQuery";
import { claimHeldText, runLabel } from "./guardTexts";
import { hostAddressOf, hostOfInstance } from "./instanceHost";
import { minutesBefore, minutesSince } from "./minutes";
import type { ActivityGroup } from "./models/ActivityGroup";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { instanceInput } from "./sqlLocalInputs";
import { defineSqlLocalTool } from "./sqlLocalTool";

export function statusTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_status",
    description: "Who is working on a local SQL Server: its state, the claim on it (holder, minutes left, note) or none, and the agents that wrote to it in the last minutes (agent, run, what, how many times, how long ago). Look before a restore, reset or remove, which are refused while another agent's claim or recent writes stand in the way.",
    input: { name: instanceInput },
    readOnly: true,
    instance: (value) => value.name,
    request: (value) => `status of ${value.name}`,
    handler: (value, environment) => status(environment, value.name),
  });
}

async function status(env: SqlLocalEnvironment, name: string): Promise<OutsideToolResult> {
  const now = env.options.now();
  const claim = await activeClaim(env, name);
  const writes = await recentWrites(env.deps.db, { vault: env.context.vault, instance: name, since: minutesBefore(now, env.options.activityWindowMinutes) });
  const sections = [await stateLine(env, name), claim ? claimHeldText(name, claim, now) : `No claim on ${name}.`, writesSection(writes, now, env.options.activityWindowMinutes)];

  return { text: sections.join("\n\n"), rows: writes.length };
}

async function stateLine(env: SqlLocalEnvironment, name: string): Promise<string> {
  const listed = await env.access.client.listSql(env.context.vault);

  if (!listed.ok) {
    return `State of ${name} unknown: ${listed.message}`;
  }

  const instance = listed.value.find((candidate) => candidate.name === name);

  return instance ? `${name} is ${instance.state} (${hostOfInstance(listed.value, env.context.vault, name)}). ${thisPcText(name, instance.hostPort)}` : `${name} is not a local SQL Server of this vault: sql_local_provision starts one.`;
}

function thisPcText(name: string, hostPort: number | null | undefined): string {
  const address = hostAddressOf(hostPort);

  return address ? `From this PC: ${address} (127.0.0.1 only).` : `No port is published on this PC: sql_local_publish gives ${name} one.`;
}

function writesSection(writes: ActivityGroup[], now: Date, windowMinutes: number): string {
  if (writes.length === 0) {
    return `No writes in the last ${windowMinutes} min.`;
  }

  const rows = writes.map((write) => [write.agentId, runLabel(write.runId), write.tool, write.writes, minutesSince(write.lastAt, now)]);

  return `Writes in the last ${windowMinutes} min:\n${toMarkdownTable(["agent", "run", "tool", "writes", "last, min ago"], rows)}`;
}
