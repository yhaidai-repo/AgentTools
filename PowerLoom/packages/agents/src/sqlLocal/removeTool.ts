import { z } from "zod";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { failure } from "../sandbox/sandboxResults";
import { guardReplacement } from "./activityGuard";
import { setConnectionEnabled, unregisterConnection } from "./connectionRegistry";
import { hostOfInstance } from "./instanceHost";
import { connectionNamed, pointsAt } from "./localConnections";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { instanceInput } from "./sqlLocalInputs";
import { defineSqlLocalTool } from "./sqlLocalTool";

interface RemoveInput {
  name: string;
  volumes?: boolean;
}

export function removeTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_remove",
    description: "Remove a local SQL Server's container. Its data and backups are kept unless `volumes` is true, which deletes them for good: all its databases, the template and every backup. While the data is kept, its Local SQL connection stays but is switched off, remembering the server's port on this PC, and a provision of the same name finds the data again, switches the connection on and asks for the same port; with `volumes` the connection is unregistered. Refused while another agent holds a claim on the server (sql_local_claim) or wrote to it in the last 15 minutes (sql_local_status shows who). In a chat, say what will be removed and get the user's go-ahead first.",
    input: { name: instanceInput, volumes: z.boolean().optional().describe("true = also delete the data and backup volumes (irreversible). Default false.") },
    destructive: true,
    instance: (value) => value.name,
    request: (value) => `remove ${value.name}${value.volumes ? " with its volumes" : ""}`,
    handler: (value, environment) => remove(environment, value),
  });
}

async function remove(env: SqlLocalEnvironment, value: RemoveInput): Promise<OutsideToolResult> {
  const blocked = await guardReplacement(env, value.name, "removal");

  if (blocked) {
    return blocked;
  }

  const listed = await env.access.client.listSql(env.context.vault);

  if (!listed.ok) {
    return failure(listed);
  }

  const withVolumes = value.volumes === true;
  const answer = await env.access.client.removeSql(env.context.vault, value.name, withVolumes);

  if (!answer.ok) {
    return failure(answer);
  }

  const removed = `Removed the container of ${value.name}${withVolumes ? " and deleted its data and backups" : "; its data and backups are kept"}.`;
  const unregistered = await unregisterOwn(env, value.name, hostOfInstance(listed.value, env.context.vault, value.name), withVolumes);

  return { text: `${removed} ${unregistered.text}`, note: unregistered.failed ? unregistered.text : undefined };
}

// The vault's Local SQL connection of that name follows the container, but only when it points at this instance's host: one of
// that name that points at another server is not this instance's and stays. With the data kept it is switched off, not
// removed: it still holds the port, so a provision of the same name publishes the same one again.
async function unregisterOwn(env: SqlLocalEnvironment, name: string, host: string, withVolumes: boolean): Promise<{ text: string; failed: boolean }> {
  const registered = connectionNamed(await env.options.readLocalSql(), name);

  if (!registered) {
    return { text: "No Local SQL connection of that name was registered.", failed: false };
  }

  if (!pointsAt(registered, host)) {
    return { text: `The Local SQL connection ${name} points at another server (${registered.server}) and was left alone.`, failed: false };
  }

  if (!withVolumes) {
    return switchOff(env, name);
  }

  const answer = await unregisterConnection(env, name);

  return answer.ok ? { text: `Unregistered the Local SQL connection ${name}; a provision of the same name registers it again.`, failed: false } : { text: `Unregistering the Local SQL connection ${name} failed: ${answer.message} Remove it in Settings → Data access → Local SQL.`, failed: true };
}

async function switchOff(env: SqlLocalEnvironment, name: string): Promise<{ text: string; failed: boolean }> {
  const answer = await setConnectionEnabled(env, name, false);

  return answer.ok ? { text: `Switched off the Local SQL connection ${name}; it keeps the server's port, and a provision of the same name switches it on again.`, failed: false } : { text: `Switching off the Local SQL connection ${name} failed: ${answer.message} Switch it off in Settings → Data access → Local SQL.`, failed: true };
}
